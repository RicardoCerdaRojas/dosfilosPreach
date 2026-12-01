import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Cancelar y reactivar ya no hacen oscilar el estado (relanzamiento, fase 0).
 * Antes `cancelSubscription` escribía `cancelled` y el siguiente evento de
 * Stripe lo volvía a `active`; la página mostraba «Cancelar» y «Reactivar» al
 * revés, y elegir plan abría una SEGUNDA suscripción.
 */
const BORRAR = '__borrar__';
const AHORA = '__ahora__';
const docs = new Map<string, Record<string, unknown>>();
const updates: Array<{ ruta: string; data: Record<string, unknown> }> = [];
const stripeUpdates: Array<{ id: string; data: Record<string, unknown> }> = [];
let respuestaStripe: Record<string, unknown> = {};
let listaStripe: Array<Record<string, unknown>> = [];
const listados: Array<Record<string, unknown>> = [];

vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('../../config/appCheckOptions', () => ({ appCheckCallableOptions: () => ({}) }));
vi.mock('../../config/stripe', () => ({
    stripe: {
        subscriptions: {
            update: async (id: string, data: Record<string, unknown>) => { stripeUpdates.push({ id, data }); return respuestaStripe; },
            list: async (p: Record<string, unknown>) => { listados.push(p); return { data: listaStripe }; },
        },
    },
}));
vi.mock('../../admin/auditLog', () => ({ writeAuditLog: () => {} }));
vi.mock('../../library/processingBalance', () => ({ setPlanQuotaAdmin: async () => {}, setExegesisPlanQuotaAdmin: async () => {} }));
const db = {
    collection: (c: string) => ({
        doc: (id: string) => ({
            get: async () => ({ exists: docs.has(`${c}/${id}`), data: () => docs.get(`${c}/${id}`) }),
            update: async (d: Record<string, unknown>) => { updates.push({ ruta: `${c}/${id}`, data: d }); },
        }),
    }),
};
vi.mock('firebase-admin/firestore', () => ({
    getFirestore: () => db,
    FieldValue: { delete: () => BORRAR, serverTimestamp: () => AHORA },
}));
vi.mock('firebase-admin', () => ({ firestore: () => db }));

const { cancelSubscription } = await import('../cancelSubscription');
const { reactivateSubscription } = await import('../reactivateSubscription');
const { changePlanForUser } = await import('../../admin/changePlanForUser');
const llamar = (fn: unknown, uid: string, data: unknown = {}) =>
    (fn as (r: unknown) => Promise<unknown>)({ auth: { uid }, data });
const ultimo = () => updates[updates.length - 1]!.data;

beforeEach(() => {
    docs.clear();
    updates.length = 0;
    stripeUpdates.length = 0;
});

describe('cancelSubscription', () => {
    it('marca el fin del período y deja el estado de Stripe, no `cancelled`', async () => {
        docs.set('users/u1', { subscription: { id: 'sub_1', planId: 'pro', status: 'active' } });
        respuestaStripe = { status: 'active', current_period_end: 1_702_600_000 };
        await llamar(cancelSubscription, 'u1');
        expect(stripeUpdates[0]).toEqual({ id: 'sub_1', data: { cancel_at_period_end: true } });
        expect(ultimo()).toMatchObject({ 'subscription.status': 'active', 'subscription.cancelAtPeriodEnd': true });
    });

    it('encuentra el id también en `stripeSubscriptionId`', async () => {
        docs.set('users/u1', { subscription: { stripeSubscriptionId: 'sub_9', planId: 'pro', status: 'trialing' } });
        respuestaStripe = { status: 'trialing', current_period_end: 1_702_600_000 };
        await llamar(cancelSubscription, 'u1');
        expect(stripeUpdates[0]!.id).toBe('sub_9');
        expect(ultimo()['subscription.status']).toBe('trialing');
    });
});

describe('reactivateSubscription', () => {
    it('escribe el estado real de Stripe (una prueba sigue en `trialing`)', async () => {
        docs.set('users/u1', { subscription: { id: 'sub_1', planId: 'pro', status: 'trialing', cancelAtPeriodEnd: true } });
        respuestaStripe = { status: 'trialing' };
        await llamar(reactivateSubscription, 'u1');
        expect(ultimo()).toMatchObject({ 'subscription.status': 'trialing', 'subscription.cancelAtPeriodEnd': false });
    });
});

describe('changePlanForUser (panel)', () => {
    beforeEach(() => {
        docs.set('users/admin', { role: 'super_admin' });
        docs.set('plans/pro', { stripePriceIds: { monthly: 'price_pro' }, limits: {} });
        docs.set('plans/team', { stripePriceIds: { monthly: 'price_team' }, limits: {} });
    });

    it('una suscripción en prueba se cambia en Stripe y NO se vuelve cortesía', async () => {
        docs.set('users/u1', { stripeCustomerId: 'cus_1', subscription: { id: 'sub_1', planId: 'pro', status: 'trialing' } });
        listaStripe = [
            { id: 'sub_vieja', status: 'canceled', items: { data: [{ id: 'si_v' }] } },
            { id: 'sub_1', status: 'trialing', items: { data: [{ id: 'si_1' }] } },
        ];
        await llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' });
        expect(listados[listados.length - 1]).toMatchObject({ status: 'all' });
        expect(stripeUpdates[0]!.id).toBe('sub_1');
        expect(ultimo()['subscription.status']).toBe('trialing');
        expect(ultimo()['subscription.id']).toBe('sub_1');
    });

    it('REVISIÓN: una suscripción impaga también está viva; su id queda guardado aunque faltara', async () => {
        docs.set('users/u1', { stripeCustomerId: 'cus_1', subscription: { planId: 'pro', status: 'active' } });
        listaStripe = [{ id: 'sub_7', status: 'unpaid', items: { data: [{ id: 'si_7' }] } }];
        await llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' });
        expect(stripeUpdates[0]!.id).toBe('sub_7');
        expect(ultimo()).toMatchObject({ 'subscription.status': 'unpaid', 'subscription.id': 'sub_7' });
    });

    it('sin suscripción viva en Stripe: cortesía activa y se borra el id muerto', async () => {
        docs.set('users/u1', { stripeCustomerId: 'cus_1', subscription: { id: 'sub_1', planId: 'pro', status: 'cancelled' } });
        listaStripe = [{ id: 'sub_1', status: 'canceled', items: { data: [{ id: 'si_1' }] } }];
        await llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' });
        expect(stripeUpdates).toHaveLength(0);
        expect(ultimo()).toMatchObject({ 'subscription.status': 'active', 'subscription.id': BORRAR });
    });
});
