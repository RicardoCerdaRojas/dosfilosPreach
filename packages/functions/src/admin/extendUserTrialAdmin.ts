import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { stripe } from '../config/stripe';
import { writeAuditLog } from './auditLog';
import { appCheckCallableOptions } from '../config/appCheckOptions';
import { derechoEfectivo, idDeSuscripcionDeStripe } from '../billing/derechoEfectivo';
import { LIMITES_DE_PRUEBA } from '../billing/planesDelRelanzamiento';
import { setPlanQuotaAdmin, setExegesisPlanQuotaAdmin } from '../library/processingBalance';

const DIA_MS = 24 * 60 * 60 * 1000;

/** Desde la fecha MÁS TARDÍA entre hoy y el fin vigente: una vencida se reabre, una vigente se alarga. */
export function sumarDias(finVigente: Date | null, dias: number, ahora: Date = new Date()): Date {
    const ancla = finVigente && finVigente > ahora ? finVigente : ahora;
    return new Date(ancla.getTime() + dias * DIA_MS);
}

interface ExtendUserTrialAdminRequest {
    userId: string;
    days: number;
    reason: string;
}

/**
 * Cloud Function: Admin extends a user's trial period.
 *
 * Distinct from the user-self-service `extendTrial`:
 *   - Caller is super_admin acting on behalf of any user
 *   - No quota / one-time-use limit (admin discretion)
 *   - Requires a `reason` for the audit log
 *   - Updates BOTH Stripe (if there's an active subscription) AND Firestore
 *
 * Bounds: `days` must be 1..90 to prevent fat-fingered "9999 days" mistakes
 * that would create a permanent free-rider account.
 */
export const extendUserTrialAdmin = onCall<ExtendUserTrialAdminRequest>(
    { ...appCheckCallableOptions(), secrets: ['STRIPE_SECRET_KEY'] },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError('unauthenticated', 'User must be authenticated');
        }

        const callerUid = request.auth.uid;
        const db = admin.firestore();

        const callerDoc = await db.collection('users').doc(callerUid).get();
        if (!callerDoc.exists || callerDoc.data()?.role !== 'super_admin') {
            throw new HttpsError('permission-denied', 'Only super admins can extend trials');
        }

        const { userId, days, reason } = request.data ?? ({} as ExtendUserTrialAdminRequest);
        if (!userId || !reason?.trim()) {
            throw new HttpsError('invalid-argument', 'userId and reason are required');
        }
        if (!Number.isFinite(days) || days < 1 || days > 90) {
            throw new HttpsError('invalid-argument', 'days must be between 1 and 90');
        }

        const userRef = db.collection('users').doc(userId);
        const userDoc = await userRef.get();
        if (!userDoc.exists) {
            throw new HttpsError('not-found', `User ${userId} not found`);
        }
        const userData = userDoc.data()!;

        let stripeSubId = idDeSuscripcionDeStripe(userData.subscription);
        let currentTrialEnd: Date | null;
        let newTrialEnd: Date;
        let enStripe = stripeSubId ? await stripe.subscriptions.retrieve(stripeSubId) : null;

        // Una suscripción que Stripe ya terminó no cuenta: se archiva y la
        // cuenta recibe la prueba completa como cualquiera sin Stripe (el
        // regalo del relanzamiento, D5, a quien dejó de pagar).
        if (enStripe && (enStripe.status === 'canceled' || enStripe.status === 'incomplete_expired')) {
            await userRef.update({ suscripcionAnterior: userData.subscription, subscription: FieldValue.delete() });
            delete userData.subscription;
            stripeSubId = null;
            enStripe = null;
        }
        const derecho = derechoEfectivo(userData, new Date());

        if (stripeSubId && enStripe) {
            // Con Stripe: la prueba es la de Stripe. Solo si está viva, y si
            // Stripe no acepta el cambio NO se escribe nada (antes se ignoraba
            // el error y se escribía `trialing`: una suscripción cancelada en
            // Stripe quedaba en «pago» para siempre).
            if (enStripe.status !== 'trialing' && enStripe.status !== 'active') {
                throw new HttpsError('failed-precondition', `La suscripción de Stripe está en «${enStripe.status}»; no se puede extender su prueba.`);
            }
            currentTrialEnd = enStripe.trial_end ? new Date(enStripe.trial_end * 1000) : null;
            newTrialEnd = sumarDias(currentTrialEnd, days);
            await stripe.subscriptions.update(stripeSubId, {
                trial_end: Math.floor(newTrialEnd.getTime() / 1000),
                proration_behavior: 'none',
            });
            await userRef.update({
                'subscription.trialEnd': Timestamp.fromDate(newTrialEnd),
                'subscription.status': 'trialing',
                'subscription.updatedAt': FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
            });
        } else if (derecho.situacion === 'cortesia') {
            // Una cortesía ya tiene su plan completo; pasarla a `trialing` le
            // quitaba la cortesía al vencer y la sacaba de la renovación mensual.
            throw new HttpsError('failed-precondition', 'La cuenta tiene un plan de cortesía; no necesita prueba.');
        } else {
            // Sin Stripe: la prueba completa del relanzamiento (`trial.fin`,
            // Pro hasta esa fecha; `derechoEfectivo`). Se acumula sobre la vigente.
            currentTrialEnd = (userData.trial?.fin?.toDate?.() as Date | undefined) ?? null;
            const reabre = !currentTrialEnd || currentTrialEnd <= new Date();
            newTrialEnd = sumarDias(currentTrialEnd, days);
            await userRef.update({
                'trial.fin': Timestamp.fromDate(newTrialEnd),
                'trial.nivel': 'pro',
                // Abrir o reabrir es una prueba NUEVA: su inicio y su origen
                // (el ciclo de correos de la fase 3 cuenta desde aquí y vuelve a
                // mandar sus avisos del fin). Alargar una vigente no los toca:
                // una prueba de registro sigue recibiendo su serie de bienvenida.
                ...(reabre
                    ? { 'trial.inicio': Timestamp.fromDate(new Date()), 'trial.origen': 'panel' }
                    : {}),
                updatedAt: FieldValue.serverTimestamp(),
            });
            // Una prueba que se abre o reabre (el regalo del relanzamiento, D5)
            // trae sus baldes; alargar una prueba vigente no los recarga.
            if (reabre) {
                await setPlanQuotaAdmin(userId, 'standard', LIMITES_DE_PRUEBA.standardPagesPerMonth);
                await setPlanQuotaAdmin(userId, 'premium', LIMITES_DE_PRUEBA.premiumPagesPerMonth);
                await setExegesisPlanQuotaAdmin(userId, LIMITES_DE_PRUEBA.exegesisUsdPerMonth);
            }
        }

        writeAuditLog({
            actorUid: callerUid,
            actorEmail: callerDoc.data()?.email,
            action: 'user.extend_trial',
            targetUid: userId,
            targetEmail: userData.email,
            details: {
                days,
                previousTrialEnd: currentTrialEnd?.toISOString() ?? null,
                newTrialEnd: newTrialEnd.toISOString(),
                reason,
            },
        });

        return { success: true, newTrialEnd: newTrialEnd.toISOString() };
    },
);
