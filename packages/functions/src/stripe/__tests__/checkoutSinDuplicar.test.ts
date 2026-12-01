import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * El checkout no abre una SEGUNDA suscripción sobre una viva (revisión
 * adversarial, fase 0): dos suscripciones cobraban doble y los eventos de la
 * vieja pisaban el estado de la nueva.
 */
const docs = new Map<string, Record<string, unknown>>();
let enStripe: Record<string, unknown> | Error = {};
const sesiones: Array<Record<string, unknown>> = [];

vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('../../config/appCheckOptions', () => ({ appCheckCallableOptions: () => ({}) }));
vi.mock('../../admin/renovarCuotaDeCortesia', () => ({ esCuentaDeCortesia: () => false }));
vi.mock('../../config/stripe', () => ({
    stripe: {
        subscriptions: { retrieve: async () => { if (enStripe instanceof Error) throw enStripe; return enStripe; } },
        customers: { create: async () => ({ id: 'cus_nuevo' }) },
        checkout: { sessions: { create: async (p: Record<string, unknown>) => { sesiones.push(p); return { id: 'cs_1', url: 'https://pagar' }; } } },
    },
}));
vi.mock('firebase-admin/firestore', () => ({
    getFirestore: () => ({
        collection: (c: string) => ({
            doc: (id: string) => ({
                get: async () => ({ exists: docs.has(`${c}/${id}`), data: () => docs.get(`${c}/${id}`) }),
                update: async () => {},
            }),
        }),
    }),
}));

const { createCheckoutSession } = await import('../createCheckoutSession');
const pagar = (data: Record<string, unknown> = { priceId: 'price_pro' }) =>
    (createCheckoutSession as unknown as (r: unknown) => Promise<unknown>)({ auth: { uid: 'u1' }, data });

beforeEach(() => {
    docs.clear();
    sesiones.length = 0;
    process.env.FRONTEND_URL = 'https://app';
});

describe('createCheckoutSession — sin segunda suscripción', () => {
    it('con una suscripción viva (aunque esté en mora) se rechaza', async () => {
        docs.set('users/u1', { email: 'x@y', stripeCustomerId: 'cus_1', subscription: { id: 'sub_1', planId: 'pro', status: 'past_due' } });
        enStripe = { status: 'past_due' };
        await expect(pagar()).rejects.toMatchObject({ code: 'already-exists' });
        expect(sesiones).toHaveLength(0);
    });

    it('con la suscripción terminada en Stripe se abre el pago', async () => {
        docs.set('users/u1', { email: 'x@y', stripeCustomerId: 'cus_1', subscription: { id: 'sub_1', planId: 'pro', status: 'cancelled' } });
        enStripe = { status: 'canceled' };
        await pagar();
        expect(sesiones).toHaveLength(1);
    });

    it('si Stripe no conoce el id (id falso del super admin) se trata como terminada', async () => {
        docs.set('users/u1', { email: 'x@y', stripeCustomerId: 'cus_1', subscription: { id: 'sub_falso', planId: 'team', status: 'active' } });
        enStripe = new Error('No such subscription');
        await pagar();
        expect(sesiones).toHaveLength(1);
    });

    it('comprar un paquete no se bloquea por tener suscripción', async () => {
        docs.set('users/u1', { email: 'x@y', stripeCustomerId: 'cus_1', subscription: { id: 'sub_1', planId: 'pro', status: 'active' } });
        enStripe = { status: 'active' };
        process.env.STRIPE_PRICE_PACK_STANDARD_S = 'price_pack';
        await pagar({ packId: 'standard-s' });
        expect(sesiones).toHaveLength(1);
        expect(sesiones[0]!.mode).toBe('payment');
    });
});
