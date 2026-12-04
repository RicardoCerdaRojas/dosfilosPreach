import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { render } from '@react-email/render';
import { appCheckCallableOptions } from '../config/appCheckOptions';
import { derechoEfectivo } from '../billing/derechoEfectivo';
import { abrirOAlargarPrueba } from './abrirPrueba';
import { writeAuditLogAndWait } from './auditLog';
import { enviarCorreo } from '../emails/enviarCorreo';
import { AnuncioDelRelanzamiento, asuntoDelAnuncio } from '../emails/templates/relanzamiento/AnuncioDelRelanzamiento';
import { REMITENTE_DEL_FUNDADOR, fechaLarga, primerNombre } from '../emails/ciclo/datosDelCiclo';
import { zonaValida } from '../emails/ciclo/calendario';

/**
 * El regalo del relanzamiento (fase 5, D5): un mes completo a quien hoy está
 * en acceso esencial, con el correo de anuncio firmado por el fundador.
 *
 *   { }                         → la lista de cuentas que lo recibirían (no escribe nada)
 *   { confirmar: true, uids }   → a cada una: abre 30 días (`trial.origen='regalo'`),
 *                                 recarga los baldes y manda el anuncio
 *
 * Una vez por cuenta: el reclamo `regalosDelRelanzamiento/{uid}` se crea con
 * `create()` antes de tocar la cuenta, así dos clics o dos pestañas no regalan
 * dos veces. La lista se vuelve a revisar al confirmar (la situación pudo
 * cambiar). El ciclo de correos (fase 3) manda después los avisos del fin
 * (faltan 7, mañana, día 30); la serie de bienvenida no, que es del registro.
 */

export const DIAS_DEL_REGALO = 30;
export const COLECCION_DE_REGALOS = 'regalosDelRelanzamiento';
const MAX_POR_LLAMADA = 50;

export interface Candidata {
    uid: string;
    nombre: string;
    correo: string;
    creada: string | null;
}

export type ResultadoDelRegalo =
    | { uid: string; resultado: 'regalado'; fin: string; correo: 'enviado' | 'fallo' }
    | { uid: string; resultado: 'ya-recibio' | 'no-corresponde' | 'error'; detalle?: string };

/** ¿Le toca el regalo hoy? Solo quien está en acceso esencial (nunca el admin, ni una cuenta deshabilitada) y tiene correo. */
export function corresponde(datos: FirebaseFirestore.DocumentData | undefined, ahora: Date): boolean {
    if (!datos || datos.role === 'super_admin' || datos.status === 'disabled') return false;
    if (typeof datos.email !== 'string' || !datos.email.includes('@')) return false;
    return derechoEfectivo(datos as never, ahora).situacion === 'esencial';
}

/** Un pedido de borrado que sigue en pie (la purga lo cierra con 'done'; el pastor puede cancelarlo). */
const BORRADO_SIN_EFECTO = new Set(['cancelled', 'invalid']);
function pidioBorrarse(pedido: FirebaseFirestore.DocumentSnapshot): boolean {
    return pedido.exists && !BORRADO_SIN_EFECTO.has(String(pedido.get('status')));
}

/** Uids con el acceso deshabilitado en Auth (el pedido de borrado y «Deshabilitar» lo hacen). */
async function deshabilitadosEnAuth(uids: string[]): Promise<Set<string>> {
    const fuera = new Set<string>();
    for (let i = 0; i < uids.length; i += 100) {
        const { users } = await admin.auth().getUsers(uids.slice(i, i + 100).map((uid) => ({ uid })));
        for (const u of users) if (u.disabled) fuera.add(u.uid);
    }
    return fuera;
}

function aIso(v: unknown): string | null {
    const d = (v as { toDate?: () => Date } | undefined)?.toDate?.();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
}

async function exigirSuperAdmin(uid: string | undefined) {
    if (!uid) throw new HttpsError('unauthenticated', 'Sign-in required');
    const quien = await admin.firestore().collection('users').doc(uid).get();
    if (quien.get('role') !== 'super_admin') throw new HttpsError('permission-denied', 'Solo el super admin');
    return quien;
}

async function listar(ahora: Date): Promise<{ candidatas: Candidata[]; yaRecibieron: number }> {
    const db = admin.firestore();
    const [usuarios, regalos, borrados] = await Promise.all([
        db.collection('users').select('email', 'displayName', 'role', 'status', 'subscription', 'trial', 'createdAt').get(),
        db.collection(COLECCION_DE_REGALOS).select().get(),
        db.collection('account_deletions').select('status').get(),
    ]);
    const recibieron = new Set(regalos.docs.map((d) => d.id));
    // Quien pidió borrar su cuenta no recibe un correo de regalo.
    const seBorran = new Set(borrados.docs.filter(pidioBorrarse).map((d) => d.id));
    const posibles = usuarios.docs.filter((u) => !recibieron.has(u.id) && !seBorran.has(u.id) && corresponde(u.data(), ahora));
    const fuera = await deshabilitadosEnAuth(posibles.map((u) => u.id));
    const candidatas = posibles
        .filter((u) => !fuera.has(u.id))
        .map((u) => ({
            uid: u.id,
            nombre: typeof u.get('displayName') === 'string' ? u.get('displayName') : '',
            correo: u.get('email') as string,
            creada: aIso(u.get('createdAt')),
        }))
        .sort((a, b) => (b.creada ?? '').localeCompare(a.creada ?? ''));
    return { candidatas, yaRecibieron: recibieron.size };
}

async function regalarA(uid: string, quien: FirebaseFirestore.DocumentSnapshot, ahora: Date): Promise<ResultadoDelRegalo> {
    const porUid = quien.id;
    const db = admin.firestore();
    const userRef = db.collection('users').doc(uid);
    const [user, pedido] = await Promise.all([userRef.get(), db.collection('account_deletions').doc(uid).get()]);
    if (!corresponde(user.data(), ahora) || pidioBorrarse(pedido)) return { uid, resultado: 'no-corresponde' };
    if ((await deshabilitadosEnAuth([uid])).has(uid)) return { uid, resultado: 'no-corresponde' };

    const reclamo = db.collection(COLECCION_DE_REGALOS).doc(uid);
    try {
        await reclamo.create({ estado: 'abriendo', por: porUid, en: FieldValue.serverTimestamp() });
    } catch {
        return { uid, resultado: 'ya-recibio' };
    }

    const datos = user.data()!;
    let fin: Date;
    let anterior: Date | null;
    try {
        ({ nuevoFin: fin, anterior } = await abrirOAlargarPrueba(userRef, datos, DIAS_DEL_REGALO, 'regalo', ahora, { soloSinStripe: true }));
    } catch (e) {
        // Sin prueba abierta no hay regalo: se suelta el reclamo para poder
        // reintentar. `abrirOAlargarPrueba` escribe la prueba al final, así que
        // un error no deja una prueba abierta sin baldes ni correo.
        await reclamo.delete().catch(() => undefined);
        return { uid, resultado: 'error', detalle: e instanceof Error ? e.message : String(e) };
    }

    const locale = datos.preferredLanguage === 'en' ? 'en' : 'es';
    const ajustes = await userRef.collection('settings').doc('avisosDeCuenta').get();
    const zona = zonaValida(ajustes.get('zonaHoraria'));
    let correo: 'enviado' | 'fallo' = 'fallo';
    try {
        const html = await render(AnuncioDelRelanzamiento({
            datos: { nombre: primerNombre(datos.displayName, locale), locale, fechaFin: fechaLarga(fin, zona, locale) },
        }));
        await enviarCorreo({
            para: datos.email,
            asunto: asuntoDelAnuncio(locale),
            html,
            // Le cambió el acceso: aviso de la cuenta, llega aunque haya
            // desactivado las novedades.
            tipo: 'aviso',
            de: REMITENTE_DEL_FUNDADOR,
            responderA: 'ricardo@dosfilos.com',
            idempotencia: `regalo_${uid}`,
        });
        correo = 'enviado';
    } catch (e) {
        // El mes ya está abierto: el regalo vale aunque el correo falle; el
        // panel lo muestra para reenviarlo a mano.
        console.error(`[regalo] el anuncio falló para ${uid}`, e);
    }
    await reclamo.set({ estado: 'regalado', correo, fin: fin.toISOString(), en: FieldValue.serverTimestamp() }, { merge: true });
    // Una entrada por cuenta, como «Extender prueba»: se ve en su auditoría.
    // Se espera: la función termina al volver del bucle y cortaría la última.
    await writeAuditLogAndWait({
        actorUid: porUid,
        actorEmail: quien.get('email'),
        action: 'user.extend_trial',
        targetUid: uid,
        targetEmail: datos.email,
        details: {
            days: DIAS_DEL_REGALO,
            previousTrialEnd: anterior?.toISOString() ?? null,
            newTrialEnd: fin.toISOString(),
            reason: 'Regalo del relanzamiento (D5)',
            anuncio: correo,
        },
    });
    return { uid, resultado: 'regalado', fin: fin.toISOString(), correo };
}

/**
 * Con nombre, no en línea: `scripts/check-functions-secrets.sh` toma como
 * opciones el primer `{...}` tras el nombre de la función, y un tipo en línea
 * le ocultaba `secrets`.
 */
interface PedidoDelRegalo {
    confirmar?: boolean;
    uids?: unknown;
}

export const regaloDelRelanzamiento = onCall<PedidoDelRegalo>(
    { ...appCheckCallableOptions(), secrets: ['STRIPE_SECRET_KEY', 'RESEND_API_KEY', 'CORREO_FIRMA'], timeoutSeconds: 300 },
    async (request) => {
        const quien = await exigirSuperAdmin(request.auth?.uid);
        const ahora = new Date();

        if (request.data?.confirmar !== true) return listar(ahora);

        const uids = request.data.uids;
        if (!Array.isArray(uids) || uids.length === 0 || uids.length > MAX_POR_LLAMADA || !uids.every((u) => typeof u === 'string' && u.length > 0)) {
            throw new HttpsError('invalid-argument', `uids: entre 1 y ${MAX_POR_LLAMADA} ids`);
        }
        const resultados: ResultadoDelRegalo[] = [];
        // De a una: cada regalo puede tocar Stripe y Resend; son pocas cuentas.
        for (const uid of new Set(uids as string[])) {
            resultados.push(await regalarA(uid, quien, ahora));
        }

        return { resultados };
    },
);
