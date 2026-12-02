import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { stripe } from '../config/stripe';
import { getFirestore } from 'firebase-admin/firestore';
import { getPackById, resolveStripePriceId } from './creditPackCatalog';
import { appCheckCallableOptions } from '../config/appCheckOptions';
import { derechoEfectivo, idDeSuscripcionDeStripe } from '../billing/derechoEfectivo';

/** ¿La suscripción guardada sigue viva en Stripe? Si Stripe no la conoce, no. */
async function tieneSuscripcionViva(sub: FirebaseFirestore.DocumentData | undefined): Promise<boolean> {
    const id = idDeSuscripcionDeStripe(sub);
    if (!id) return false;
    try {
        const enStripe = await stripe.subscriptions.retrieve(id);
        return enStripe.status !== 'canceled' && enStripe.status !== 'incomplete_expired';
    } catch (error) {
        console.warn(`[createCheckoutSession] ${id} no se pudo leer en Stripe; se trata como terminada`, error);
        return false;
    }
}

/** Checkout pide que el fin de una prueba quede al menos 48 h en el futuro. */
const MINIMO_TRIAL_END_MS = 48 * 60 * 60 * 1000;

/**
 * El `trial_end` de Stripe para quien elige plan (relanzamiento, fase 1, D4):
 * quien paga DURANTE la prueba completa conserva sus días (el primer cobro
 * llega el día que vence); quien paga después paga desde hoy. Nadie recibe
 * una segunda prueba (antes cada actualización regalaba otros 30 días).
 */
export function finDePruebaParaStripe(cuenta: Parameters<typeof derechoEfectivo>[0], ahora: Date): number | null {
    const derecho = derechoEfectivo(cuenta, ahora);
    if (derecho.situacion !== 'prueba' || !derecho.hasta) return null;
    if (derecho.hasta.getTime() - ahora.getTime() < MINIMO_TRIAL_END_MS) return null;
    return Math.floor(derecho.hasta.getTime() / 1000);
}

interface CheckoutSessionData {
    /** When `packId` is set, `priceId` is ignored — the catalog resolves the
     *  Stripe price from env vars. Otherwise this is the subscription price. */
    priceId?: string;
    /** When set, the checkout session is a one-time credit-pack purchase. */
    packId?: string;
    successUrl?: string;
    cancelUrl?: string;
    /** Retirado (fase 1, D7): un navegador viejo que lo mande recibe un error claro. */
    isNewRegistration?: boolean;
}

export const createCheckoutSession = onCall<CheckoutSessionData>(
    {
        ...appCheckCallableOptions(),
        secrets: [
            'STRIPE_SECRET_KEY',
            // Credit pack price IDs are read at request time; declaring them here
            // ensures Firebase injects them into the runtime env.
            'STRIPE_PRICE_PACK_STANDARD_S',
            'STRIPE_PRICE_PACK_STANDARD_M',
            'STRIPE_PRICE_PACK_STANDARD_L',
            'STRIPE_PRICE_PACK_PREMIUM_S',
            'STRIPE_PRICE_PACK_PREMIUM_M',
            'STRIPE_PRICE_PACK_PREMIUM_L',
            // Exégesis packs (Fase 3 of EXEGESIS_PRICING_INTEGRATION).
            'STRIPE_PRICE_PACK_EXEGESIS_S',
            'STRIPE_PRICE_PACK_EXEGESIS_M',
            'STRIPE_PRICE_PACK_EXEGESIS_L',
        ],
    },
    async (request) => {
    const { priceId, packId, successUrl, cancelUrl, isNewRegistration = false } = request.data;

    // El registro con pago primero se retiró (fase 1, D7): toda cuenta nace en
    // la prueba completa y se paga desde dentro de la app.
    if (isNewRegistration) {
        throw new HttpsError('failed-precondition', 'registro-con-pago-retirado');
    }
    if (!request.auth) {
        throw new HttpsError('unauthenticated', 'User must be authenticated');
    }
    const userId = request.auth.uid;

    // Resolve the Stripe price for this checkout (subscription priceId or pack catalog).
    let resolvedPriceId: string | undefined = priceId;
    let pack: ReturnType<typeof getPackById>;
    if (packId) {
        pack = getPackById(packId);
        if (!pack) {
            throw new HttpsError('invalid-argument', `Unknown credit pack id: ${packId}`);
        }
        resolvedPriceId = resolveStripePriceId(pack);
        if (!resolvedPriceId) {
            throw new HttpsError(
                'failed-precondition',
                `Stripe price for pack ${packId} not configured (env var ${pack.stripePriceIdEnv} missing)`,
            );
        }
    }
    if (!resolvedPriceId) {
        throw new HttpsError('invalid-argument', 'priceId or packId is required');
    }

    try {
        const db = getFirestore();
        const userRef = db.collection('users').doc(userId);
        const userDoc = await userRef.get();
        if (!userDoc.exists) {
            throw new HttpsError('not-found', 'User profile not found');
        }
        const userData = userDoc.data()!;
        let customerId: string = userData.stripeCustomerId;

        // Una SEGUNDA suscripción no: quien ya tiene una viva (aunque esté
        // en mora) cambia de plan o de tarjeta sobre la suya. Dos
        // suscripciones cobraban doble y los eventos de la vieja pisaban
        // a la nueva (revisión adversarial, fase 0 del relanzamiento).
        if (!packId && await tieneSuscripcionViva(userData.subscription)) {
            throw new HttpsError('already-exists', 'ya-tiene-suscripcion');
        }

        // Create Stripe customer if doesn't exist
        if (!customerId) {
            const customer = await stripe.customers.create({
                email: userData.email,
                metadata: { firebaseUID: userId },
            });
            customerId = customer.id;
            await userRef.update({ stripeCustomerId: customerId });
        }

        const baseUrl = process.env.FRONTEND_URL;
        const finalSuccessUrl = packId
            ? successUrl || `${baseUrl}/dashboard/library?packPurchase=success`
            : successUrl || `${baseUrl}/dashboard/settings?tab=subscription&success=true&session_id={CHECKOUT_SESSION_ID}`;
        const finalCancelUrl = cancelUrl
            || (packId ? `${baseUrl}/dashboard/library?packPurchase=canceled` : `${baseUrl}/pricing?canceled=true`);

        const metadata: Record<string, string> = { firebaseUID: userId };
        if (packId && pack) {
            metadata.packId = packId;
            metadata.packMode = pack.mode;
            metadata.packPages = String(pack.pages);
        }

        // Two modes:
        //   - credit pack: one-time payment, no subscription_data
        //   - subscription: customer-based; trial only to keep the days left
        //     of the app's full trial (`finDePruebaParaStripe`)
        let session;
        if (packId) {
            session = await stripe.checkout.sessions.create({
                customer: customerId,
                payment_method_types: ['card'],
                line_items: [{ price: resolvedPriceId, quantity: 1 }],
                mode: 'payment',
                success_url: finalSuccessUrl,
                cancel_url: finalCancelUrl,
                metadata,
                payment_intent_data: { metadata },
                allow_promotion_codes: true,
                billing_address_collection: 'required',
            });
        } else {
            const trialEnd = finDePruebaParaStripe(userData, new Date());
            session = await stripe.checkout.sessions.create({
                customer: customerId,
                payment_method_types: ['card'],
                line_items: [{ price: resolvedPriceId, quantity: 1 }],
                mode: 'subscription',
                success_url: finalSuccessUrl,
                cancel_url: finalCancelUrl,
                metadata,
                allow_promotion_codes: true,
                billing_address_collection: 'required',
                subscription_data: trialEnd ? { trial_end: trialEnd, metadata } : { metadata },
            });
        }

        return { sessionId: session.id, url: session.url };
    } catch (error: any) {
        if (error instanceof HttpsError) throw error;
        console.error('Error creating checkout session:', error);
        throw new HttpsError('internal', error.message || 'Failed to create checkout session');
    }
});
