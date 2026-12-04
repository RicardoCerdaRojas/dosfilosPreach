import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «Extender prueba» del panel respeta la regla de acceso (revisión adversarial,
 * fase 0 del relanzamiento). Antes escribía `trialing` sobre cualquier cuenta:
 * una suscripción cancelada en Stripe quedaba en «pago» para siempre, una
 * cortesía perdía su plan al vencer, y en una cuenta sin plan no hacía nada.
 */
const updates: Array<Record<string, unknown>> = [];
const stripeUpdates: Array<{ id: string; data: Record<string, unknown> }> = [];
const docs = new Map<string, Record<string, unknown>>();
let enStripe: Record<string, unknown> = {};
let stripeFalla = false;
let baldesFallan = false;

vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('../../config/appCheckOptions', () => ({ appCheckCallableOptions: () => ({}) }));
vi.mock('../auditLog', () => ({ writeAuditLog: () => {} }));
const baldes: Array<[string, number]> = [];
vi.mock('../../library/processingBalance', () => ({
    setPlanQuotaAdmin: async (_u: string, modo: string, n: number) => {
        if (baldesFallan) throw new Error('Firestore no responde');
        baldes.push([modo, n]);
    },
    setExegesisPlanQuotaAdmin: async (_u: string, usd: number) => { baldes.push(['exegesis', usd]); },
}));
vi.mock('../../config/stripe', () => ({
    stripe: {
        subscriptions: {
            retrieve: async () => enStripe,
            update: async (id: string, data: Record<string, unknown>) => {
                if (stripeFalla) throw new Error('Stripe no acepta');
                stripeUpdates.push({ id, data });
                return {};
            },
        },
    },
}));
vi.mock('firebase-admin/firestore', () => ({
    FieldValue: { serverTimestamp: () => '__ahora__', delete: () => '__borrar__' },
    Timestamp: { fromDate: (d: Date) => ({ toDate: () => d }) },
}));
vi.mock('firebase-admin', () => ({
    firestore: () => ({
        collection: (c: string) => ({
            doc: (id: string) => ({
                get: async () => ({ exists: docs.has(`${c}/${id}`), data: () => docs.get(`${c}/${id}`) }),
                update: async (d: Record<string, unknown>) => { updates.push(d); },
            }),
        }),
    }),
}));

const { extendUserTrialAdmin, sumarDias } = await import('../extendUserTrialAdmin');
const { abrirOAlargarPrueba } = await import('../abrirPrueba');
const extender = (userId = 'u1', days = 30) =>
    (extendUserTrialAdmin as unknown as (r: unknown) => Promise<{ newTrialEnd: string }>)(
        { auth: { uid: 'admin' }, data: { userId, days, reason: 'regalo del relanzamiento' } });

beforeEach(() => {
    docs.clear();
    updates.length = 0;
    stripeUpdates.length = 0;
    stripeFalla = false;
    baldesFallan = false;
    baldes.length = 0;
    docs.set('users/admin', { role: 'super_admin' });
});

describe('extendUserTrialAdmin', () => {
    it('cuenta sin plan: escribe la prueba completa (`trial.fin`), no toca la suscripción', async () => {
        docs.set('users/u1', { email: 'x' });
        const antes = Date.now();
        await extender();
        expect(updates).toHaveLength(1);
        const fin = (updates[0]!['trial.fin'] as { toDate(): Date }).toDate().getTime();
        expect(fin - antes).toBeGreaterThanOrEqual(30 * 864e5 - 1000);
        expect(updates[0]).toMatchObject({ 'trial.nivel': 'pro', 'trial.origen': 'panel' });
        expect(updates[0]).not.toHaveProperty('subscription.status');
        // El regalo trae los baldes de la prueba.
        expect(baldes).toEqual([['standard', 1000], ['premium', 100], ['exegesis', 6]]);
    });

    it('alargar una prueba vigente no recarga los baldes ni le cambia inicio ni origen (sigue su serie de bienvenida)', async () => {
        const fin = new Date(Date.now() + 5 * 864e5);
        docs.set('users/u1', { trial: { fin: { toDate: () => fin }, origen: 'alta' } });
        await extender('u1', 10);
        expect(baldes).toHaveLength(0);
        expect(updates[0]).not.toHaveProperty('trial.inicio');
        expect(updates[0]).not.toHaveProperty('trial.origen');
    });

    it('fase 3: abrir o reabrir es una prueba nueva: inicio de hoy (el ciclo de correos vuelve a avisar el fin)', async () => {
        const vencida = new Date(Date.now() - 3 * 864e5);
        docs.set('users/u1', { trial: { inicio: { toDate: () => new Date(0) }, fin: { toDate: () => vencida }, origen: 'alta' } });
        const antes = Date.now();
        await extender('u1', 30);
        const inicio = (updates[0]!['trial.inicio'] as { toDate(): Date }).toDate().getTime();
        expect(inicio).toBeGreaterThanOrEqual(antes - 1000);
        expect(updates[0]).toMatchObject({ 'trial.origen': 'panel' });
    });

    it('cortesía: se rechaza y no se escribe nada', async () => {
        docs.set('users/u1', { subscription: { planId: 'pro', status: 'active' } });
        await expect(extender()).rejects.toThrow(/cortesía/);
        expect(updates).toHaveLength(0);
    });

    it('REVISIÓN: suscripción ya terminada en Stripe (la Pro de abril): se archiva y recibe la prueba completa', async () => {
        const vieja = { id: 'sub_1', planId: 'pro', status: 'past_due' };
        docs.set('users/u1', { subscription: vieja });
        enStripe = { status: 'canceled', trial_end: null };
        await extender();
        expect(updates[0]).toEqual({ suscripcionAnterior: vieja, subscription: '__borrar__' });
        expect(updates[1]).toMatchObject({ 'trial.nivel': 'pro', 'trial.origen': 'panel' });
        expect(stripeUpdates).toHaveLength(0);
        expect(baldes).toEqual([['standard', 1000], ['premium', 100], ['exegesis', 6]]);
    });

    it('suscripción viva pero impaga: se rechaza y no se escribe nada', async () => {
        docs.set('users/u1', { subscription: { id: 'sub_1', planId: 'pro', status: 'past_due' } });
        enStripe = { status: 'unpaid', trial_end: null };
        await expect(extender()).rejects.toThrow(/unpaid/);
        expect(updates).toHaveLength(0);
        expect(stripeUpdates).toHaveLength(0);
    });

    it('si Stripe no acepta el cambio, Firestore no se toca', async () => {
        docs.set('users/u1', { subscription: { id: 'sub_1', planId: 'pro', status: 'trialing' } });
        enStripe = { status: 'trialing', trial_end: null };
        stripeFalla = true;
        await expect(extender()).rejects.toThrow();
        expect(updates).toHaveLength(0);
    });

    it('prueba viva en Stripe: se alarga en Stripe y en la cuenta', async () => {
        docs.set('users/u1', { subscription: { stripeSubscriptionId: 'sub_9', planId: 'pro', status: 'trialing' } });
        enStripe = { status: 'trialing', trial_end: Math.floor(Date.now() / 1000) + 5 * 86400 };
        await extender('u1', 10);
        expect(stripeUpdates[0]!.id).toBe('sub_9');
        expect(updates[0]).toMatchObject({ 'subscription.status': 'trialing' });
    });
});

describe('abrirOAlargarPrueba (revisión adversarial de la fase 5)', () => {
    const ref = { id: 'u1', update: async (d: Record<string, unknown>) => { updates.push(d); } } as never;

    it('si los baldes fallan, la prueba no queda abierta (se escriben antes)', async () => {
        baldesFallan = true;
        await expect(abrirOAlargarPrueba(ref, {}, 30, 'regalo')).rejects.toThrow(/Firestore/);
        expect(updates).toHaveLength(0);
    });

    it('el regalo (soloSinStripe) no toca una suscripción viva ni una morosa', async () => {
        for (const status of ['trialing', 'active', 'past_due', 'unpaid', 'paused']) {
            enStripe = { status, trial_end: null };
            await expect(abrirOAlargarPrueba(ref, { subscription: { id: 'sub_1', planId: 'pro', status: 'canceled' } }, 30, 'regalo', new Date(), { soloSinStripe: true }))
                .rejects.toThrow(new RegExp(`«${status}».*Ciérrala en Stripe`));
        }
        expect(updates).toHaveLength(0);
        expect(stripeUpdates).toHaveLength(0);
        expect(baldes).toHaveLength(0);
    });

    it('el regalo sí se abre cuando Stripe ya la terminó (se archiva)', async () => {
        enStripe = { status: 'canceled', trial_end: null };
        const r = await abrirOAlargarPrueba(ref, { subscription: { id: 'sub_1', planId: 'pro', status: 'past_due' } }, 30, 'regalo', new Date(), { soloSinStripe: true });
        expect(r.reabrio).toBe(true);
        expect(updates[1]).toMatchObject({ 'trial.origen': 'regalo' });
    });
});

describe('sumarDias', () => {
    const ahora = new Date('2026-12-01T00:00:00Z');
    it('una prueba vigente se alarga desde su fin; una vencida se reabre desde hoy', () => {
        expect(sumarDias(new Date('2026-12-05T00:00:00Z'), 10, ahora)).toEqual(new Date('2026-12-15T00:00:00Z'));
        expect(sumarDias(new Date('2026-11-01T00:00:00Z'), 10, ahora)).toEqual(new Date('2026-12-11T00:00:00Z'));
        expect(sumarDias(null, 30, ahora)).toEqual(new Date('2026-12-31T00:00:00Z'));
    });
});
