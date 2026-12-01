import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { stripe } from '../config/stripe';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { appCheckCallableOptions } from '../config/appCheckOptions';
import { normalizarEstadoStripe } from '../billing/derechoEfectivo';

export const cancelSubscription = onCall(
    { ...appCheckCallableOptions(), secrets: ['STRIPE_SECRET_KEY'] },
    async (request) => {
    if (!request.auth) {
        throw new HttpsError('unauthenticated', 'User must be authenticated');
    }

    const userId = request.auth.uid;

    try {
        const db = getFirestore();
        const userDoc = await db.collection('users').doc(userId).get();

        if (!userDoc.exists) {
            throw new HttpsError('not-found', 'User profile not found');
        }

        const userData = userDoc.data()!;
        // El registro con pago primero guardaba el id en `stripeSubscriptionId`.
        const subscriptionId = userData.subscription?.id ?? userData.subscription?.stripeSubscriptionId;

        if (!subscriptionId) {
            throw new HttpsError('failed-precondition', 'No active subscription found');
        }

        // Cancel at period end (grace period)
        const subscription = await stripe.subscriptions.update(subscriptionId, {
            cancel_at_period_end: true,
        });

        // El estado sigue siendo el de Stripe (`active` o `trialing`) hasta el
        // fin del período; lo que cambia es `cancelAtPeriodEnd`. Escribir
        // `cancelled` aquí hacía oscilar el estado con el webhook.
        await db.collection('users').doc(userId).update({
            'subscription.status': normalizarEstadoStripe(subscription.status),
            'subscription.cancelledAt': FieldValue.serverTimestamp(),
            'subscription.cancelAtPeriodEnd': true,
            'subscription.updatedAt': FieldValue.serverTimestamp(),
        });

        return {
            success: true,
            cancelAt: new Date(subscription.current_period_end * 1000),
        };
    } catch (error: any) {
        console.error('Error canceling subscription:', error);
        throw new HttpsError('internal', error.message || 'Failed to cancel subscription');
    }
});
