import { beforeEach, describe, expect, it, vi } from 'vitest';

/** «Reiniciar cuota» del panel siembra el plan que rige HOY (fase 1), no el `planId` suelto. */
const docs = new Map<string, Record<string, unknown>>();
const baldes: Array<[string, number]> = [];

vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('../../config/appCheckOptions', () => ({ appCheckCallableOptions: () => ({}) }));
vi.mock('../auditLog', () => ({ writeAuditLog: () => {} }));
vi.mock('../../library/processingBalance', () => ({
    setPlanQuotaAdmin: async (_u: string, modo: string, n: number) => { baldes.push([modo, n]); },
    setExegesisPlanQuotaAdmin: async (_u: string, usd: number) => { baldes.push(['exegesis', usd]); },
}));
vi.mock('firebase-admin', () => ({
    firestore: () => ({
        collection: (c: string) => ({ doc: (id: string) => ({ get: async () => ({ exists: docs.has(`${c}/${id}`), data: () => docs.get(`${c}/${id}`) }) }) }),
    }),
}));

const { resetUserPlanQuota } = await import('../resetUserPlanQuota');
const reiniciar = () => (resetUserPlanQuota as unknown as (r: unknown) => Promise<unknown>)(
    { auth: { uid: 'admin' }, data: { userId: 'u1', reason: 'soporte' } });

beforeEach(() => {
    docs.clear(); baldes.length = 0;
    docs.set('users/admin', { role: 'super_admin' });
    docs.set('plans/pro', { limits: { standardPagesPerMonth: 2500, premiumPagesPerMonth: 150, exegesisUsdPerMonth: 10 } });
    docs.set('plans/esencial', { limits: { standardPagesPerMonth: 0, premiumPagesPerMonth: 0, exegesisUsdPerMonth: 0 } });
});

describe('resetUserPlanQuota', () => {
    it('un Pro cancelado no recupera la cuota de Pro: rige el esencial', async () => {
        docs.set('users/u1', { subscription: { id: 'sub_1', planId: 'pro', status: 'cancelled' } });
        await reiniciar();
        expect(baldes).toEqual([['standard', 0], ['premium', 0], ['exegesis', 0]]);
    });

    it('una cortesía Pro recibe la cuota de Pro', async () => {
        docs.set('users/u1', { subscription: { planId: 'pro', status: 'active' } });
        await reiniciar();
        expect(baldes).toEqual([['standard', 2500], ['premium', 150], ['exegesis', 10]]);
    });
});
