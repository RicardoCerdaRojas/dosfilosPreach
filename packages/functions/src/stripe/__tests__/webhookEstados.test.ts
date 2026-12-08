import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Lo que el webhook escribe en `users/{uid}.subscription` (relanzamiento, fase 0):
 * estados traducidos a los de la app, gracia desde el primer fallo, el pago no
 * pisa `trialing`, y un cambio de precio en Stripe cambia el plan.
 */
const BORRAR = '__borrar__';
const AHORA = '__ahora__';
const docs = new Map<string, Record<string, unknown>>();
const updates: Array<{ ruta: string; data: Record<string, unknown> }> = [];
let suscripcion: Record<string, unknown> = {};

vi.mock('firebase-functions/v2/https', () => ({ onRequest: (_o: unknown, h: unknown) => h }));
vi.mock('../../config/stripe', () => ({
    STRIPE_WEBHOOK_SECRET: 'whsec_prueba',
    stripe: {
        webhooks: { constructEvent: (raw: string) => JSON.parse(raw) },
        subscriptions: { retrieve: async () => suscripcion },
    },
}));
vi.mock('../../emails/resendClient', () => ({ resend: { emails: { send: async () => ({}) } } }));
const eventos: Array<{ eventId: string; eventName: string; props?: Record<string, unknown> }> = [];
vi.mock('../../analytics/eventoDelServidor', () => ({ registrarEventoDelServidor: async (d: { eventId: string; eventName: string }) => { eventos.push(d); } }));
vi.mock('../../library/processingBalance', () => ({
    addPackAdmin: async () => {}, setPlanQuotaAdmin: async () => {},
    addExegesisPackAdmin: async () => {}, setExegesisPlanQuotaAdmin: async () => {},
}));
vi.mock('firebase-admin/firestore', () => {
    const ref = (ruta: string): Record<string, unknown> => ({
        get: async () => ({ exists: docs.has(ruta), data: () => docs.get(ruta) }),
        set: async (d: Record<string, unknown>) => { docs.set(ruta, d); },
        update: async (d: Record<string, unknown>) => { updates.push({ ruta, data: d }); },
        collection: (c: string) => coleccion(`${ruta}/${c}`),
    });
    const coleccion = (ruta: string) => ({
        doc: (id: string) => ref(`${ruta}/${id}`),
        get: async () => ({
            docs: [...docs.entries()]
                .filter(([k]) => k.startsWith(`${ruta}/`) && k.split('/').length === ruta.split('/').length + 1)
                .map(([k, v]) => ({ id: k.split('/').pop(), data: () => v })),
        }),
    });
    return {
        getFirestore: () => ({ collection: coleccion }),
        FieldValue: { delete: () => BORRAR, serverTimestamp: () => AHORA, increment: (n: number) => n },
    };
});

const { stripeWebhook } = await import('../webhook');

async function enviar(type: string, object: Record<string, unknown>) {
    const res = { status: () => res, send: () => res, json: () => res };
    await (stripeWebhook as unknown as (req: unknown, res: unknown) => Promise<void>)(
        { headers: { 'stripe-signature': 'firma' }, rawBody: JSON.stringify({ type, data: { object } }) },
        res,
    );
}

const ultimo = () => updates[updates.length - 1]!.data;
const sub = (extra: Record<string, unknown> = {}) => ({
    id: 'sub_1', status: 'active', metadata: { firebaseUID: 'u1' },
    current_period_start: 1_700_000_000, current_period_end: 1_702_600_000, cancel_at_period_end: false,
    items: { data: [{ price: { id: 'price_pro' } }] }, ...extra,
});

beforeEach(() => {
    docs.clear();
    updates.length = 0;
    docs.set('plans/pro', { stripePriceIds: { monthly: 'price_pro' }, limits: {} });
    docs.set('plans/basic', { stripePriceIds: { monthly: 'price_basic' }, limits: {} });
    docs.set('users/u1', { subscription: { id: 'sub_1', planId: 'pro', status: 'active' } });
});

/** `updated` lee la suscripción fresca de Stripe: el evento y Stripe dicen lo mismo, salvo que se pruebe lo contrario. */
async function actualizada(s: Record<string, unknown>) {
    suscripcion = s;
    await enviar('customer.subscription.updated', s);
}

describe('customer.subscription.updated', () => {
    it('traduce `canceled` (Stripe) a `cancelled` (app)', async () => {
        await actualizada(sub({ status: 'canceled' }));
        expect(ultimo()['subscription.status']).toBe('cancelled');
    });

    it('un cambio de precio en Stripe cambia el plan', async () => {
        await actualizada(sub({ items: { data: [{ price: { id: 'price_basic' } }] } }));
        expect(ultimo()).toMatchObject({ 'subscription.planId': 'basic', 'subscription.stripePriceId': 'price_basic' });
    });

    it('un precio desconocido no toca el plan', async () => {
        await actualizada(sub({ items: { data: [{ price: { id: 'price_raro' } }] } }));
        expect(ultimo()).not.toHaveProperty('subscription.planId');
    });

    it('al salir de la mora se borra el inicio de la gracia; en mora no', async () => {
        await actualizada(sub({ status: 'active' }));
        expect(ultimo()['subscription.pastDueSince']).toBe(BORRAR);
        await actualizada(sub({ status: 'past_due' }));
        expect(ultimo()).not.toHaveProperty('subscription.pastDueSince');
    });
});

describe('REVISIÓN: solo se aplica el evento de la suscripción guardada', () => {
    it('un evento de OTRA suscripción no toca la cuenta (updated, deleted, failed, succeeded)', async () => {
        docs.set('users/u1', { subscription: { id: 'sub_nueva', planId: 'pro', status: 'active' } });
        suscripcion = sub({ id: 'sub_vieja', status: 'past_due' });
        await enviar('customer.subscription.updated', suscripcion);
        await enviar('customer.subscription.deleted', sub({ id: 'sub_vieja', status: 'canceled' }));
        await enviar('invoice.payment_failed', { id: 'in_v', subscription: 'sub_vieja' });
        await enviar('invoice.payment_succeeded', { id: 'in_v2', subscription: 'sub_vieja' });
        expect(updates).toHaveLength(0);
    });

    it('el id guardado en `stripeSubscriptionId` también cuenta', async () => {
        docs.set('users/u1', { subscription: { stripeSubscriptionId: 'sub_1', planId: 'pro', status: 'active' } });
        await actualizada(sub({ status: 'past_due' }));
        expect(ultimo()['subscription.status']).toBe('past_due');
    });

    it('una cortesía (sin id guardado) no recibe eventos de una suscripción suelta', async () => {
        docs.set('users/u1', { subscription: { planId: 'pro', status: 'active' } });
        await enviar('customer.subscription.deleted', sub({ status: 'canceled' }));
        expect(updates).toHaveLength(0);
    });

    it('`updated` usa la suscripción fresca de Stripe, no la foto atrasada del evento', async () => {
        suscripcion = sub({ status: 'canceled' });
        await enviar('customer.subscription.updated', sub({ status: 'active', cancel_at_period_end: true }));
        expect(ultimo()['subscription.status']).toBe('cancelled');
    });
});

describe('invoice.payment_failed', () => {
    it('el primer fallo marca el inicio de la gracia; un reintento no lo mueve', async () => {
        suscripcion = sub({ status: 'past_due' });
        await enviar('invoice.payment_failed', { id: 'in_1', subscription: 'sub_1' });
        expect(ultimo()).toMatchObject({ 'subscription.status': 'past_due', 'subscription.pastDueSince': AHORA });

        docs.set('users/u1', { subscription: { id: 'sub_1', planId: 'pro', status: 'past_due', pastDueSince: new Date(), failedPaymentAttempts: 1 } });
        await enviar('invoice.payment_failed', { id: 'in_1', subscription: 'sub_1' });
        expect(ultimo()).not.toHaveProperty('subscription.pastDueSince');
        expect(ultimo()['subscription.failedPaymentAttempts']).toBe(2);
    });

    it('REVISIÓN: un fallo entregado tarde, con el cobro ya recuperado (Stripe `active`), no pone en mora', async () => {
        suscripcion = sub({ status: 'active' });
        await enviar('invoice.payment_failed', { id: 'in_2', subscription: 'sub_1' });
        expect(ultimo()['subscription.status']).toBe('active');
        expect(ultimo()).not.toHaveProperty('subscription.pastDueSince');
    });
});

describe('invoice.payment_succeeded', () => {
    it('escribe el estado real: una prueba sigue en `trialing` (antes se forzaba `active`)', async () => {
        suscripcion = sub({ status: 'trialing' });
        await enviar('invoice.payment_succeeded', { id: 'in_3', subscription: 'sub_1' });
        const escrito = updates.find((u) => u.ruta === 'users/u1')!.data;
        expect(escrito['subscription.status']).toBe('trialing');
        expect(escrito['subscription.pastDueSince']).toBe(BORRAR);
    });
});

describe('customer.subscription.deleted', () => {
    it('queda `cancelled`, sin fin de período pendiente', async () => {
        await enviar('customer.subscription.deleted', sub({ status: 'canceled' }));
        expect(ultimo()).toMatchObject({ 'subscription.status': 'cancelled', 'subscription.cancelAtPeriodEnd': false, 'subscription.endedAt': AHORA });
    });
});

describe('checkout.session.completed (usuario existente)', () => {
    it('fase 4: registra el pago con el valor del plan, aunque el checkout sea de US$0 por la prueba', async () => {
        eventos.length = 0;
        suscripcion = sub({ status: 'trialing', trial_end: 1_702_600_000, items: { data: [{ price: { id: 'price_pro', unit_amount: 1499, currency: 'usd' } }] } });
        await enviar('checkout.session.completed', { id: 'cs_9', subscription: 'sub_1', metadata: { firebaseUID: 'u1' }, customer_details: { email: 'a@b.org' } });
        expect(eventos).toEqual([expect.objectContaining({
            eventId: 'checkout_cs_9', eventName: 'checkout_completed',
            props: { plan: 'pro', value: 14.99, currency: 'USD', enPrueba: true },
        })]);
    });

    it('guarda el estado de la app', async () => {
        suscripcion = sub({ status: 'trialing', trial_end: 1_702_600_000 });
        await enviar('checkout.session.completed', { id: 'cs_1', subscription: 'sub_1', metadata: { firebaseUID: 'u1' } });
        const escrito = updates.find((u) => u.ruta === 'users/u1')!.data as { subscription: Record<string, unknown> };
        expect(escrito.subscription.status).toBe('trialing');
    });
});

describe('REVISIÓN fase 1: pagar durante la prueba no da la cuota de Pro antes de cobrar', () => {
    it('la factura de US$0 en `trialing` no escribe marcador de cuota mensual', async () => {
        suscripcion = sub({ status: 'trialing' });
        await enviar('invoice.payment_succeeded', { id: 'in_cero', subscription: 'sub_1', amount_paid: 0 });
        expect(docs.has('users/u1/monthly_grants/in_cero')).toBe(false);
    });

    it('el primer cobro real sí da la cuota', async () => {
        suscripcion = sub({ status: 'active' });
        await enviar('invoice.payment_succeeded', { id: 'in_real', subscription: 'sub_1', amount_paid: 1499 });
        expect(docs.has('users/u1/monthly_grants/in_real')).toBe(true);
    });

    it('el checkout en `trialing` no acredita el bono inicial; activa sí', async () => {
        docs.set('plans/pro', { stripePriceIds: { monthly: 'price_pro' }, limits: {}, bonusInitial: { standardPages: 2500, premiumPages: 150 } });
        suscripcion = sub({ status: 'active' });
        await enviar('checkout.session.completed', { id: 'cs_1', subscription: 'sub_1', metadata: { firebaseUID: 'u1' } });
        expect(docs.has('users/u1/bonus_grants/sub_1')).toBe(true);
        docs.delete('users/u1/bonus_grants/sub_1');
        suscripcion = sub({ status: 'trialing', trial_end: 1_702_600_000 });
        await enviar('checkout.session.completed', { id: 'cs_2', subscription: 'sub_1', metadata: { firebaseUID: 'u1' } });
        expect(docs.has('users/u1/bonus_grants/sub_1')).toBe(false);
    });
});

describe('REVISIÓN fase 4: el cobro real es el pago del embudo', () => {
    it('factura cobrada: `payment_succeeded` con el monto; factura de US$0: nada', async () => {
        eventos.length = 0;
        suscripcion = sub({ status: 'active' });
        await enviar('invoice.payment_succeeded', { id: 'in_cobro', subscription: 'sub_1', amount_paid: 1499, currency: 'usd', customer_email: 'a@b.org' });
        expect(eventos).toEqual([expect.objectContaining({ eventId: 'cobro_in_cobro', eventName: 'payment_succeeded', props: { value: 14.99, currency: 'USD' } })]);
        eventos.length = 0;
        suscripcion = sub({ status: 'trialing' });
        await enviar('invoice.payment_succeeded', { id: 'in_cero2', subscription: 'sub_1', amount_paid: 0 });
        expect(eventos).toHaveLength(0);
    });

    it('precio sin `unit_amount` (por tramos): el checkout se registra sin valor, no con 0', async () => {
        eventos.length = 0;
        suscripcion = sub({ status: 'active', items: { data: [{ price: { id: 'price_pro', unit_amount: null, currency: 'usd' } }] } });
        await enviar('checkout.session.completed', { id: 'cs_t', subscription: 'sub_1', metadata: { firebaseUID: 'u1' } });
        expect(eventos[0]!.props).not.toHaveProperty('value');
    });
});

describe('registro con pago primero (retirado en la fase 1)', () => {
    it('una sesión vieja con isNewRegistration no crea un registro pendiente ni toca cuentas', async () => {
        suscripcion = sub({ id: 'sub_nuevo', metadata: {} });
        await enviar('checkout.session.completed', {
            id: 'cs_viejo', mode: 'subscription', subscription: 'sub_nuevo', customer: 'cus_1',
            customer_email: 'a@b.c', metadata: { isNewRegistration: 'true', displayName: 'A', locale: 'es' },
        });
        expect([...docs.keys()].filter((k) => k.startsWith('pending_registrations/'))).toEqual([]);
        expect(updates).toEqual([]);
    });
});
