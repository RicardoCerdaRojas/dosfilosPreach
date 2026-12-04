import { HttpsError } from 'firebase-functions/v2/https';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { stripe } from '../config/stripe';
import { derechoEfectivo, idDeSuscripcionDeStripe } from '../billing/derechoEfectivo';
import { LIMITES_DE_PRUEBA } from '../billing/planesDelRelanzamiento';
import { setPlanQuotaAdmin, setExegesisPlanQuotaAdmin } from '../library/processingBalance';

const DIA_MS = 24 * 60 * 60 * 1000;

/** Desde la fecha MÁS TARDÍA entre hoy y el fin vigente: una vencida se reabre, una vigente se alarga. */
export function sumarDias(finVigente: Date | null, dias: number, ahora: Date = new Date()): Date {
    const ancla = finVigente && finVigente > ahora ? finVigente : ahora;
    return new Date(ancla.getTime() + dias * DIA_MS);
}

/** Quién abrió la prueba: el ciclo de correos (fase 3) solo manda la bienvenida a 'alta'. */
export type OrigenDeLaPrueba = 'panel' | 'regalo';

export interface PruebaAbierta {
    anterior: Date | null;
    nuevoFin: Date;
    /** Se abrió o reabrió (no solo se alargó una vigente). */
    reabrio: boolean;
}

/**
 * Abre o alarga la prueba de una cuenta (antes, el cuerpo de
 * `extendUserTrialAdmin`; ahora también lo usa el regalo del relanzamiento).
 *
 *   - Con Stripe vivo (`trialing`/`active`): alarga la prueba de Stripe. Si
 *     Stripe no acepta, no se escribe nada.
 *   - Con Stripe ya terminado: se archiva la suscripción y la cuenta recibe la
 *     prueba completa como cualquiera sin Stripe.
 *   - Cortesía: no necesita prueba.
 *   - Sin Stripe: `trial.fin` (Pro hasta esa fecha). Abrir o reabrir es una
 *     prueba NUEVA (inicio, origen y baldes); alargar una vigente no los toca.
 */
export async function abrirOAlargarPrueba(
    userRef: FirebaseFirestore.DocumentReference,
    datos: FirebaseFirestore.DocumentData,
    dias: number,
    origen: OrigenDeLaPrueba,
    ahora: Date = new Date(),
    /**
     * El regalo promete «sin tarjeta, al terminar no se cobra nada»: con una
     * suscripción de Stripe que no está terminada (viva, morosa o pausada) no
     * se toca nada y se explica por qué.
     */
    opciones: { soloSinStripe?: boolean } = {},
): Promise<PruebaAbierta> {
    const userData = { ...datos };
    let stripeSubId = idDeSuscripcionDeStripe(userData.subscription);
    let enStripe = stripeSubId ? await stripe.subscriptions.retrieve(stripeSubId) : null;

    if (enStripe && (enStripe.status === 'canceled' || enStripe.status === 'incomplete_expired')) {
        await userRef.update({ suscripcionAnterior: userData.subscription, subscription: FieldValue.delete() });
        delete userData.subscription;
        stripeSubId = null;
        enStripe = null;
    }
    const derecho = derechoEfectivo(userData as never, ahora);

    if (stripeSubId && enStripe && opciones.soloSinStripe) {
        throw new HttpsError('failed-precondition', `Tiene una suscripción de Stripe en «${enStripe.status}». Ciérrala en Stripe y vuelve a intentar.`);
    }
    if (stripeSubId && enStripe) {
        if (enStripe.status !== 'trialing' && enStripe.status !== 'active') {
            throw new HttpsError('failed-precondition', `La suscripción de Stripe está en «${enStripe.status}»; no se puede extender su prueba.`);
        }
        const anterior = enStripe.trial_end ? new Date(enStripe.trial_end * 1000) : null;
        const nuevoFin = sumarDias(anterior, dias, ahora);
        await stripe.subscriptions.update(stripeSubId, {
            trial_end: Math.floor(nuevoFin.getTime() / 1000),
            proration_behavior: 'none',
        });
        await userRef.update({
            'subscription.trialEnd': Timestamp.fromDate(nuevoFin),
            'subscription.status': 'trialing',
            'subscription.updatedAt': FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
        });
        return { anterior, nuevoFin, reabrio: false };
    }
    if (derecho.situacion === 'cortesia') {
        throw new HttpsError('failed-precondition', 'La cuenta tiene un plan de cortesía; no necesita prueba.');
    }

    const anterior = (userData.trial?.fin?.toDate?.() as Date | undefined) ?? null;
    const reabrio = !anterior || anterior <= ahora;
    const nuevoFin = sumarDias(anterior, dias, ahora);
    // Los baldes ANTES que la prueba: si algo falla a mitad, la cuenta no
    // queda en prueba sin baldes (y quien llama puede reintentar).
    if (reabrio) {
        await setPlanQuotaAdmin(userRef.id, 'standard', LIMITES_DE_PRUEBA.standardPagesPerMonth);
        await setPlanQuotaAdmin(userRef.id, 'premium', LIMITES_DE_PRUEBA.premiumPagesPerMonth);
        await setExegesisPlanQuotaAdmin(userRef.id, LIMITES_DE_PRUEBA.exegesisUsdPerMonth);
    }
    await userRef.update({
        'trial.fin': Timestamp.fromDate(nuevoFin),
        'trial.nivel': 'pro',
        // El ciclo de correos cuenta desde `trial.inicio` y vuelve a mandar sus
        // avisos del fin; alargar una vigente no los toca (una prueba de
        // registro sigue recibiendo su serie de bienvenida).
        ...(reabrio ? { 'trial.inicio': Timestamp.fromDate(ahora), 'trial.origen': origen } : {}),
        updatedAt: FieldValue.serverTimestamp(),
    });
    return { anterior, nuevoFin, reabrio };
}
