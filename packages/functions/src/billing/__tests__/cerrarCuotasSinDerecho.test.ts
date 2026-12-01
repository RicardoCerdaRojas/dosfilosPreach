import { beforeEach, describe, expect, it, vi } from 'vitest';

const llamadas: Array<[string, string, number]> = [];
vi.mock('firebase-functions/v2/scheduler', () => ({ onSchedule: (_o: unknown, h: unknown) => h }));
vi.mock('../../library/processingBalance', () => ({
    setPlanQuotaAdmin: async (uid: string, modo: string, n: number) => { llamadas.push([uid, modo, n]); },
    setExegesisPlanQuotaAdmin: async (uid: string, usd: number) => { llamadas.push([uid, 'exegesis', usd]); },
}));
vi.mock('firebase-admin/firestore', () => ({ getFirestore: () => ({}), FieldValue: { serverTimestamp: () => 'ahora' } }));

const { tieneCuotaSinDerecho, cerrarCuotas } = await import('../cerrarCuotasSinDerecho');
const AHORA = new Date('2026-12-20T12:00:00Z');
const conSaldo = { processingBalance: { planStandardPages: 400, planPremiumPages: 0, planExegesisUsd: 3.5, packExegesisUsd: 6 } };

beforeEach(() => { llamadas.length = 0; });

describe('tieneCuotaSinDerecho', () => {
    it('prueba vencida con saldo de plan: sí', () => {
        expect(tieneCuotaSinDerecho({ ...conSaldo, trial: { fin: new Date('2026-12-10') } }, AHORA)).toBe(true);
    });
    it('prueba vigente, pago o cortesía: no', () => {
        expect(tieneCuotaSinDerecho({ ...conSaldo, trial: { fin: new Date('2026-12-30') } }, AHORA)).toBe(false);
        expect(tieneCuotaSinDerecho({ ...conSaldo, subscription: { id: 'sub_1', planId: 'pro', status: 'active' } }, AHORA)).toBe(false);
        expect(tieneCuotaSinDerecho({ ...conSaldo, subscription: { planId: 'pro', status: 'active' } }, AHORA)).toBe(false);
    });
    it('REVISIÓN: mora recién llegada, sin fecha todavía: no se cierra (se espera a `payment_failed`)', () => {
        expect(tieneCuotaSinDerecho({ ...conSaldo, subscription: { id: 'sub_1', planId: 'pro', status: 'past_due' } }, AHORA)).toBe(false);
        expect(tieneCuotaSinDerecho({ ...conSaldo, subscription: { id: 'sub_1', planId: 'pro', status: 'past_due', pastDueSince: new Date('2026-12-01') } }, AHORA)).toBe(true);
    });

    it('esencial sin saldo de plan (solo paquetes): no hay nada que cerrar', () => {
        expect(tieneCuotaSinDerecho({ processingBalance: { packExegesisUsd: 9 } }, AHORA)).toBe(false);
    });
});

describe('cerrarCuotas', () => {
    it('deja en cero los tres baldes del plan de quien perdió el derecho, y registra la corrida', async () => {
        const escritos: Record<string, unknown>[] = [];
        const db = {
            collection: (c: string) => c === 'users'
                ? { get: async () => ({ docs: [
                    { id: 'vencida1', data: () => ({ ...conSaldo, trial: { fin: new Date('2026-12-10') } }) },
                    { id: 'pagador1', data: () => ({ ...conSaldo, subscription: { id: 'sub_1', planId: 'pro', status: 'active' } }) },
                  ] }) }
                : { doc: () => ({ set: async (d: Record<string, unknown>) => { escritos.push(d); } }) },
        };
        const r = await cerrarCuotas(db as never, AHORA);
        expect(r).toEqual({ revisadas: 2, cerradas: 1, fallidas: 0 });
        expect(llamadas).toEqual([['vencida1', 'standard', 0], ['vencida1', 'premium', 0], ['vencida1', 'exegesis', 0]]);
        expect(escritos[0]).toMatchObject({ cerradas: 1 });
    });
});
