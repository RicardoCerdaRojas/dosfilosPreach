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
// Suscripciones que `retrieve` conoce por id (cliente anidado, etc.).
let porId: Record<string, Record<string, unknown>> = {};
let fallaUpdate = false;
let tipoFallaUpdate = 'StripeConnectionError';
let fallaList = false;
let fallaFirestore = false;

vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('../../config/appCheckOptions', () => ({ appCheckCallableOptions: () => ({}) }));
vi.mock('../../config/stripe', () => ({
    stripe: {
        subscriptions: {
            update: async (id: string, data: Record<string, unknown>) => {
                if (fallaUpdate) throw Object.assign(new Error('caído'), { type: tipoFallaUpdate });
                stripeUpdates.push({ id, data });
                return respuestaStripe;
            },
            list: async (p: Record<string, unknown>) => {
                listados.push(p);
                if (fallaList) throw Object.assign(new Error('caído'), { type: 'StripeConnectionError' });
                return { data: listaStripe.filter((s) => !s.customer || s.customer === p.customer), has_more: false };
            },
            retrieve: async (id: string) => {
                const s = porId[id] ?? listaStripe.find((x) => x.id === id);
                if (!s) throw Object.assign(new Error('No such'), { code: 'resource_missing' });
                return s;
            },
        },
    },
}));
vi.mock('../../admin/auditLog', () => ({ writeAuditLog: () => {} }));
vi.mock('../../library/processingBalance', () => ({ setPlanQuotaAdmin: async () => {}, setExegesisPlanQuotaAdmin: async () => {} }));
const db = {
    collection: (c: string) => ({
        doc: (id: string) => ({
            get: async () => ({ exists: docs.has(`${c}/${id}`), data: () => docs.get(`${c}/${id}`) }),
            update: async (d: Record<string, unknown>) => {
                if (fallaFirestore) throw new Error('Firestore caído');
                updates.push({ ruta: `${c}/${id}`, data: d });
            },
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
    listados.length = 0;
    porId = {};
    fallaUpdate = false;
    tipoFallaUpdate = 'StripeConnectionError';
    fallaList = false;
    fallaFirestore = false;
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
        docs.set('plans/free', { limits: {} });
        respuestaStripe = {};
    });
    const viva = (id: string, extra: Record<string, unknown> = {}) =>
        ({ id, status: 'active', metadata: { firebaseUID: 'u1' }, items: { data: [{ id: `si_${id}` }] }, ...extra });

    it('una suscripción en prueba se cambia en Stripe y NO se vuelve cortesía', async () => {
        docs.set('users/u1', { stripeCustomerId: 'cus_1', subscription: { id: 'sub_1', planId: 'pro', status: 'trialing' } });
        listaStripe = [
            { id: 'sub_vieja', status: 'canceled', items: { data: [{ id: 'si_v' }] } },
            { id: 'sub_1', status: 'trialing', items: { data: [{ id: 'si_1' }] }, metadata: { firebaseUID: 'u1' } },
        ];
        await llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' });
        expect(listados[listados.length - 1]).toMatchObject({ status: 'all' });
        expect(stripeUpdates[0]!.id).toBe('sub_1');
        expect(ultimo()['subscription.status']).toBe('trialing');
        expect(ultimo()['subscription.id']).toBe('sub_1');
    });

    it('REVISIÓN: una suscripción impaga también está viva; su id queda guardado aunque faltara', async () => {
        docs.set('users/u1', { stripeCustomerId: 'cus_1', subscription: { planId: 'pro', status: 'active' } });
        listaStripe = [{ id: 'sub_7', status: 'unpaid', items: { data: [{ id: 'si_7' }] }, metadata: { firebaseUID: 'u1' } }];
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

    it('la suscripción en el cliente ANIDADO (registro con pago primero) se cambia y su id se conserva', async () => {
        // Antes sólo se miraba `stripeCustomerId` de la raíz (un pack comprado
        // después lo crea): no veía la suscripción, la volvía cortesía y
        // borraba su id, y seguía cobrando el plan viejo.
        docs.set('users/u1', {
            stripeCustomerId: 'cus_pack',
            subscription: { stripeCustomerId: 'cus_reg', stripeSubscriptionId: 'sub_reg', planId: 'pro', status: 'active' },
        });
        listaStripe = [];
        porId = { sub_reg: { id: 'sub_reg', customer: 'cus_reg', status: 'active', metadata: {}, items: { data: [{ id: 'si_reg' }] } } };
        await llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' });
        expect(stripeUpdates[0]).toMatchObject({ id: 'sub_reg', data: { items: [{ id: 'si_reg', price: 'price_team' }] } });
        expect(ultimo()).toMatchObject({ 'subscription.status': 'active', 'subscription.id': 'sub_reg' });
        expect(ultimo()['subscription.stripeSubscriptionId']).toBeUndefined();
    });

    it('sin id guardado, la del cliente anidado también se encuentra al listar', async () => {
        docs.set('users/u1', { subscription: { stripeCustomerId: 'cus_reg', planId: 'pro', status: 'active' } });
        listaStripe = [{ id: 'sub_reg', customer: 'cus_reg', status: 'trialing', metadata: { firebaseUID: 'u1' }, items: { data: [{ id: 'si_reg' }] } }];
        await llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' });
        expect(stripeUpdates[0]!.id).toBe('sub_reg');
        expect(ultimo()).toMatchObject({ 'subscription.status': 'trialing', 'subscription.id': 'sub_reg' });
    });

    it('no toca una suscripción de otra cuenta en el mismo cliente (Stripe compartido)', async () => {
        docs.set('users/u1', { stripeCustomerId: 'cus_1', subscription: { planId: 'pro', status: 'active' } });
        listaStripe = [{ id: 'sub_ajena', status: 'active', metadata: { firebaseUID: 'otro' }, items: { data: [{ id: 'si_a' }] } }];
        await llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' });
        expect(stripeUpdates).toHaveLength(0);
        expect(ultimo()['subscription.id']).toBe(BORRAR);
    });

    it('con dos suscripciones vivas no elige a ciegas: pide resolverlo en Stripe y no cambia nada', async () => {
        docs.set('users/u1', { stripeCustomerId: 'cus_1', subscription: { planId: 'pro', status: 'active' } });
        listaStripe = [
            { id: 'sub_a', status: 'active', metadata: { firebaseUID: 'u1' }, items: { data: [{ id: 'si_a' }] } },
            { id: 'sub_b', status: 'past_due', metadata: { firebaseUID: 'u1' }, items: { data: [{ id: 'si_b' }] } },
        ];
        await expect(llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' }))
            .rejects.toMatchObject({ code: 'failed-precondition', message: expect.stringContaining('sub_a, sub_b') });
        expect(stripeUpdates).toHaveLength(0);
        expect(updates).toHaveLength(0);
    });

    it('REVISIÓN: una viva SIN dueño marcado en un cliente de la cuenta frena; no se vuelve cortesía', async () => {
        // Es la del registro con pago primero cuyo id borró la versión vieja.
        docs.set('users/u1', { subscription: { stripeCustomerId: 'cus_reg', planId: 'pro', status: 'active' } });
        listaStripe = [viva('sub_reg', { customer: 'cus_reg', metadata: {} })];
        await expect(llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' }))
            .rejects.toMatchObject({ code: 'failed-precondition', message: expect.stringContaining('sub_reg') });
        expect(stripeUpdates).toHaveLength(0);
        expect(updates).toHaveLength(0);
    });

    it('bajar a gratis con la suscripción en el cliente anidado: cancela al fin del período y conserva el id', async () => {
        docs.set('users/u1', { subscription: { stripeCustomerId: 'cus_reg', stripeSubscriptionId: 'sub_reg', planId: 'pro', status: 'active' } });
        porId = { sub_reg: viva('sub_reg', { metadata: {} }) };
        await llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'free' });
        expect(stripeUpdates).toEqual([{ id: 'sub_reg', data: { cancel_at_period_end: true } }]);
        expect(ultimo()).toMatchObject({ 'subscription.id': 'sub_reg', 'subscription.cancelAtPeriodEnd': true, 'subscription.status': 'cancelled' });
    });

    it('bajar a gratis con dos vivas cancela las dos al fin del período', async () => {
        docs.set('users/u1', { stripeCustomerId: 'cus_1', subscription: { id: 'sub_b', planId: 'pro', status: 'active' } });
        listaStripe = [viva('sub_a'), viva('sub_b')];
        await llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'free' });
        expect(stripeUpdates.map((u) => u.id).sort()).toEqual(['sub_a', 'sub_b']);
        expect(ultimo()['subscription.id']).toBe('sub_b');
    });

    it('REVISIÓN: un id guardado muerto en stripeSubscriptionId se reemplaza por el de la viva', async () => {
        docs.set('users/u1', {
            stripeCustomerId: 'cus_1',
            stripeSubscriptionId: 'sub_muerta',
            subscription: { stripeSubscriptionId: 'sub_muerta', planId: 'pro', status: 'active' },
        });
        listaStripe = [viva('sub_muerta', { status: 'canceled' }), viva('sub_nueva')];
        await llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' });
        expect(ultimo()).toMatchObject({
            'subscription.id': 'sub_nueva',
            'subscription.stripeSubscriptionId': 'sub_nueva',
            stripeSubscriptionId: 'sub_nueva',
        });
    });

    it('cortesía también borra el id muerto de la raíz', async () => {
        docs.set('users/u1', { stripeSubscriptionId: 'sub_muerta', subscription: { planId: 'pro', status: 'active' } });
        porId = { sub_muerta: viva('sub_muerta', { status: 'canceled' }) };
        await llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' });
        expect(ultimo()).toMatchObject({ stripeSubscriptionId: BORRAR, 'subscription.id': BORRAR });
    });

    it('una guardada por id con el firebaseUID de OTRA cuenta no se toca', async () => {
        docs.set('users/u1', { subscription: { id: 'sub_otra', planId: 'pro', status: 'active' } });
        porId = { sub_otra: viva('sub_otra', { metadata: { firebaseUID: 'otro' } }) };
        await llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' });
        expect(stripeUpdates).toHaveLength(0);
    });

    it('una pausada por deshabilitar se cambia de precio y sigue pausada', async () => {
        docs.set('users/u1', { subscription: { id: 'sub_1', planId: 'pro', status: 'active' } });
        porId = { sub_1: viva('sub_1', { pause_collection: { behavior: 'void' }, metadata: { firebaseUID: 'u1', dosfilos_pausa: 'deshabilitada' } }) };
        await llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' });
        expect(stripeUpdates[0]!.data).not.toHaveProperty('pause_collection');
        expect(ultimo()['subscription.id']).toBe('sub_1');
    });

    it('REVISIÓN: cancelAtPeriodEnd sale de lo que Stripe dejó, no se pisa con false', async () => {
        docs.set('users/u1', { subscription: { id: 'sub_1', planId: 'pro', status: 'active', cancelAtPeriodEnd: true } });
        porId = { sub_1: viva('sub_1', { cancel_at_period_end: true }) };
        respuestaStripe = { status: 'active', cancel_at_period_end: true };
        await llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' });
        expect(ultimo()['subscription.cancelAtPeriodEnd']).toBe(true);
    });

    it('si Stripe falla al listar, no cambia nada', async () => {
        docs.set('users/u1', { stripeCustomerId: 'cus_1', subscription: { planId: 'pro', status: 'active' } });
        fallaList = true;
        await expect(llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' }))
            .rejects.toMatchObject({ code: 'unavailable' });
        expect(updates).toHaveLength(0);
    });

    it('un rechazo de Stripe que se repetiría igual sale como failed-precondition', async () => {
        docs.set('users/u1', { subscription: { id: 'sub_1', planId: 'pro', status: 'active' } });
        porId = { sub_1: viva('sub_1') };
        fallaUpdate = true;
        tipoFallaUpdate = 'StripeInvalidRequestError';
        await expect(llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' }))
            .rejects.toMatchObject({ code: 'failed-precondition' });
    });

    it('REVISIÓN: si Stripe cambió y la cuenta no se pudo guardar, el error lo dice', async () => {
        docs.set('users/u1', { subscription: { id: 'sub_1', planId: 'pro', status: 'active' } });
        porId = { sub_1: viva('sub_1') };
        fallaFirestore = true;
        await expect(llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' }))
            .rejects.toThrow(/^Stripe ya cambió \(sub_1\)/);
    });

    it('si Stripe falla al cambiar, Firestore no cambia y el error es reintentable', async () => {
        docs.set('users/u1', { stripeCustomerId: 'cus_1', subscription: { id: 'sub_1', planId: 'pro', status: 'active' } });
        listaStripe = [{ id: 'sub_1', status: 'active', metadata: { firebaseUID: 'u1' }, items: { data: [{ id: 'si_1' }] } }];
        fallaUpdate = true;
        await expect(llamar(changePlanForUser, 'admin', { userId: 'u1', newPlanId: 'team' }))
            .rejects.toMatchObject({ code: 'unavailable' });
        expect(updates).toHaveLength(0);
    });
});
