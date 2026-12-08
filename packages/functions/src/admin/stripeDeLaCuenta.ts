import { HttpsError } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import type Stripe from 'stripe';
import { stripe } from '../config/stripe';

/**
 * Lo que las acciones del panel sobre una cuenta (borrar, deshabilitar,
 * rehabilitar, en uno o en lote) hacen con su Stripe. Un solo lugar, porque
 * cada copia tenía su propio hueco: sólo el cliente de la raíz, sólo
 * suscripciones `active`, o buscar `paused` donde Stripe nunca lo pone.
 *
 * Deshabilitar y rehabilitar cambian PRIMERO la cuenta (Auth y Firestore) y
 * después el cobro: cortar el acceso a una cuenta nunca depende de que Stripe
 * responda, y un fallo al reanudar deja, a lo sumo, uso sin cobro y no cobro
 * sin uso. Si Stripe falla, el error dice qué quedó hecho; repetir la acción
 * completa lo termina (pausar y reanudar son idempotentes).
 *
 * Sólo se tolera «no existe» (`resource_missing`). La cuenta de Stripe es
 * compartida con otro negocio: nunca se toca una suscripción de otra cuenta
 * (ver `esDeOtraCuenta`).
 */

export const TERMINADAS: ReadonlySet<string> = new Set(['canceled', 'incomplete_expired']);
export const noExiste = (e: any) => e?.code === 'resource_missing' || e?.raw?.code === 'resource_missing';
const esId = (v: unknown, prefijo: string): v is string => typeof v === 'string' && v.startsWith(prefijo);

/**
 * Marca que deja la pausa de «deshabilitar»: al rehabilitar sólo se reanuda
 * lo que tiene esta marca, no una pausa puesta a mano en Stripe.
 */
export const MARCA_DE_PAUSA = 'dosfilos_pausa';
const POR_DESHABILITAR = 'deshabilitada';

/**
 * Lo que la cuenta tiene guardado de Stripe, en todas sus formas: el cliente
 * en la raíz (checkout desde la app) y en `subscription.stripeCustomerId`
 * (registro con pago primero), y la suscripción en `subscription.id` o
 * `subscription.stripeSubscriptionId`. Pueden ser de clientes DISTINTOS: un
 * pack comprado después crea un cliente en la raíz aunque la suscripción viva
 * en el cliente anidado.
 */
export function stripeGuardadoDe(userData: Record<string, any> | undefined): { clientes: string[]; suscripciones: string[]; ignorados: string[] } {
    const sub = userData?.subscription ?? {};
    const clientes = [userData?.stripeCustomerId, sub.stripeCustomerId];
    // Cada campo por separado: un valor que no es un id de Stripe en uno no
    // tapa al id válido de otro.
    const suscripciones = [sub.id, sub.stripeSubscriptionId, userData?.stripeSubscriptionId];
    const ignorados = [...clientes.filter((c) => c != null && !esId(c, 'cus_')), ...suscripciones.filter((x) => x != null && !esId(x, 'sub_'))]
        .map((v) => String(v));
    return {
        clientes: [...new Set(clientes.filter((c): c is string => esId(c, 'cus_')))],
        suscripciones: [...new Set(suscripciones.filter((x): x is string => esId(x, 'sub_')))],
        ignorados,
    };
}

// Errores que se arreglan solos reintentando; cualquier otro tipo de Stripe
// (pedido inválido, permisos, clave) se repetiría igual en cada intento.
const PASAJEROS: ReadonlySet<string> = new Set(['StripeConnectionError', 'StripeAPIError', 'StripeRateLimitError']);

export function falloDeStripe(accion: string, err: unknown, hechas: string[] = []): HttpsError {
    console.error(`[stripeDeLaCuenta] ${accion}:`, err);
    const tipo = (err as any)?.type;
    const yaHecho = hechas.length ? ` Alcanzó a cambiar: ${hechas.join(', ')}.` : '';
    if (typeof tipo === 'string' && !PASAJEROS.has(tipo)) {
        return new HttpsError('failed-precondition', `Stripe rechazó ${accion}: ${(err as any)?.message ?? tipo}.${yaHecho}`);
    }
    return new HttpsError('unavailable', `Stripe no respondió (${accion}).${yaHecho} Intenta de nuevo.`);
}

/** El error de Stripe, precedido de lo que la cuenta YA cambió. */
export function trasLaCuenta(loHecho: string, err: unknown): HttpsError {
    if (err instanceof HttpsError) return new HttpsError(err.code, `${loHecho}, pero ${err.message}`);
    return new HttpsError('internal', `${loHecho}, pero falló Stripe: ${(err as any)?.message ?? err}`);
}

/**
 * Una suscripción de otra cuenta (o de otro negocio en la misma cuenta de
 * Stripe): Dos Filos pone `firebaseUID` en la metadata de toda suscripción
 * que crea el checkout. Lo que sale de LISTAR un cliente se toca sólo si trae
 * este uid; lo guardado por id en la cuenta, salvo que traiga OTRO uid (las
 * del registro con pago primero no traían metadata).
 */
function esDeOtraCuenta(s: Stripe.Subscription, uid: string, guardada: boolean): boolean {
    const dueño = s.metadata?.firebaseUID;
    return guardada ? !!dueño && dueño !== uid : dueño !== uid;
}

/**
 * Las suscripciones vivas de la cuenta `uid`: las guardadas por id y las de
 * cada cliente guardado, sin las de otra cuenta (`esDeOtraCuenta`).
 */
export async function suscripcionesVivasDe(uid: string, userData: Record<string, any> | undefined): Promise<Stripe.Subscription[]> {
    return (await revisarStripeDeLaCuenta(uid, userData)).vivas;
}

/**
 * Como `suscripcionesVivasDe`, y además `sinDueño`: las vivas de un cliente
 * de la cuenta que no traen `firebaseUID` y no están guardadas por id. No se
 * tocan (pueden ser de otro negocio), pero pueden ser de la cuenta (registro
 * con pago primero): quien decide algo por su ausencia, como volver la cuenta
 * cortesía, debe pararse ante ellas.
 */
export async function revisarStripeDeLaCuenta(
    uid: string,
    userData: Record<string, any> | undefined,
): Promise<{ vivas: Stripe.Subscription[]; sinDueño: Stripe.Subscription[] }> {
    const { clientes, suscripciones, ignorados } = stripeGuardadoDe(userData);
    if (ignorados.length) console.warn(`[stripeDeLaCuenta] valores de Stripe que no son ids y se ignoran: ${ignorados.join(', ')}`);
    const vistas = new Map<string, Stripe.Subscription>();
    const ajenas: string[] = [];
    const sinDueño = new Map<string, Stripe.Subscription>();
    const tomar = (s: Stripe.Subscription, guardada: boolean) => {
        if (!esDeOtraCuenta(s, uid, guardada)) vistas.set(s.id, s);
        else if (!s.metadata?.firebaseUID) sinDueño.set(s.id, s);
        else ajenas.push(s.id);
    };
    for (const id of suscripciones) {
        try {
            tomar(await stripe.subscriptions.retrieve(id), true);
        } catch (err) {
            if (!noExiste(err)) throw falloDeStripe(`leer ${id}`, err);
        }
    }
    for (const cliente of clientes) {
        try {
            let desde: string | undefined;
            do {
                const lista = await stripe.subscriptions.list({ customer: cliente, status: 'all', limit: 100, ...(desde ? { starting_after: desde } : {}) });
                for (const s of lista.data) if (!vistas.has(s.id)) tomar(s, false);
                desde = lista.has_more ? lista.data[lista.data.length - 1]?.id : undefined;
            } while (desde);
        } catch (err) {
            if (!noExiste(err)) throw falloDeStripe(`listar las de ${cliente}`, err);
        }
    }
    if (ajenas.length) console.warn(`[stripeDeLaCuenta] ${uid}: suscripciones de otra cuenta, no se tocan: ${[...new Set(ajenas)].join(', ')}`);
    const viva = (s: Stripe.Subscription) => !TERMINADAS.has(s.status);
    const sinDueñoVivas = [...sinDueño.values()].filter(viva);
    if (sinDueñoVivas.length) console.warn(`[stripeDeLaCuenta] ${uid}: suscripciones vivas sin firebaseUID en un cliente de la cuenta, no se tocan: ${sinDueñoVivas.map((s) => s.id).join(', ')}`);
    return { vivas: [...vistas.values()].filter(viva), sinDueño: sinDueñoVivas };
}

/**
 * Deshabilitar: pausa el cobro (`void`: las facturas del período se anulan)
 * de TODA suscripción viva, también `trialing`, `past_due` o `unpaid` (antes
 * sólo la primera `active`, y una prueba cobraba al terminar). Lo ya pausado a
 * mano se deja como está y sin marca. Límite de Stripe: una factura que YA
 * estaba abierta (`past_due`, `incomplete`) se sigue reintentando; anularla
 * es una decisión de cobranza que no se toma aquí.
 */
export async function pausarCobro(uid: string, userData: Record<string, any> | undefined): Promise<string[]> {
    const pausadas: string[] = [];
    for (const s of await suscripcionesVivasDe(uid, userData)) {
        if (s.pause_collection) continue;
        try {
            await stripe.subscriptions.update(s.id, {
                pause_collection: { behavior: 'void' },
                metadata: { [MARCA_DE_PAUSA]: POR_DESHABILITAR },
            });
            pausadas.push(s.id);
        } catch (err) {
            if (!noExiste(err)) throw falloDeStripe(`pausar ${s.id}`, err, pausadas);
        }
    }
    return pausadas;
}

/**
 * Rehabilitar: reanuda el cobro de lo que pausó «deshabilitar». Antes se
 * buscaban suscripciones con `status: 'paused'`, pero pausar el cobro no
 * cambia el estado (sigue `active`): nunca se reanudaba nada y la cuenta
 * rehabilitada seguía con el plan sin pagar.
 */
export async function reanudarCobro(uid: string, userData: Record<string, any> | undefined): Promise<string[]> {
    const reanudadas: string[] = [];
    for (const s of await suscripcionesVivasDe(uid, userData)) {
        if (s.metadata?.[MARCA_DE_PAUSA] !== POR_DESHABILITAR) continue;
        try {
            await stripe.subscriptions.update(s.id, {
                pause_collection: '',
                metadata: { [MARCA_DE_PAUSA]: '' },
            } as unknown as Stripe.SubscriptionUpdateParams);
            reanudadas.push(s.id);
        } catch (err) {
            if (!noExiste(err)) throw falloDeStripe(`reanudar ${s.id}`, err, reanudadas);
        }
    }
    return reanudadas;
}

/**
 * Rehabilitar deshace un pedido de borrado pendiente (B2): sin esto, a los 7
 * días se purgaba una cuenta que el pastor ya volvía a usar. Antes sólo lo
 * hacía la rehabilitación de a uno, no la masiva.
 */
export async function cancelarBorradoPendiente(
    db: FirebaseFirestore.Firestore,
    userId: string,
    callerUid: string,
): Promise<boolean> {
    const ref = db.collection('account_deletions').doc(userId);
    const pedido = await ref.get();
    if (!pedido.exists || pedido.data()?.status !== 'pending') return false;
    await ref.set({ status: 'cancelled', cancelledAt: FieldValue.serverTimestamp(), cancelledBy: callerUid }, { merge: true });
    return true;
}
