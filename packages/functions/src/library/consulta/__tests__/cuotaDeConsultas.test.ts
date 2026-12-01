import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * La cuota de consultas del servidor usa el plan que da `derechoEfectivo`
 * (relanzamiento, fase 0), no `planId` suelto con «basic» de respaldo.
 */
const docs: Record<string, Record<string, unknown> | undefined> = {};
const leidos: string[] = [];

vi.mock('firebase-admin/firestore', () => {
    const snap = (ruta: string) => {
        leidos.push(ruta);
        const data = docs[ruta];
        return { exists: data !== undefined, data: () => data };
    };
    const db = {
        collection: (c: string) => ({ doc: (id: string) => ({ get: async () => snap(`${c}/${id}`) }) }),
        doc: (ruta: string) => ({ get: async () => snap(ruta) }),
    };
    return { getFirestore: () => db, FieldValue: { increment: (n: number) => n } };
});

const { revisarCuota } = await import('../cuotaDeConsultas');

const PLANES = { 'plans/free': { limits: { queriesPerMonth: 50 } }, 'plans/basic': { limits: { queriesPerMonth: 500 } }, 'plans/pro': { limits: { queriesPerMonth: 2000 } } };

beforeEach(() => {
    for (const k of Object.keys(docs)) delete docs[k];
    Object.assign(docs, PLANES);
    leidos.length = 0;
});

const planLeido = () => leidos.find((r) => r.startsWith('plans/'));

describe('revisarCuota según el derecho efectivo', () => {
    it('cuenta sin suscripción: rige el esencial (antes caía en Personal)', async () => {
        docs['users/u1'] = { email: 'x' };
        await revisarCuota('u1');
        expect(planLeido()).toBe('plans/free');
    });

    it('Pro moroso desde hace meses: rige el esencial, y con el mes gastado no consulta', async () => {
        docs['users/u2'] = { subscription: { id: 'sub_1', planId: 'pro', status: 'past_due', lastPaymentError: { attemptedAt: new Date('2026-04-07') } } };
        const periodo = new Date().toISOString().slice(0, 7);
        docs[`users/u2/usage_counters/${periodo}`] = { queriesUsed: 60 };
        const motivo = await revisarCuota('u2');
        expect(planLeido()).toBe('plans/free');
        expect(motivo).toMatch(/50 consultas/);
    });

    it('cortesía Pro: rige Pro', async () => {
        docs['users/u3'] = { subscription: { planId: 'pro', status: 'active' } };
        expect(await revisarCuota('u3')).toBeNull();
        expect(planLeido()).toBe('plans/pro');
    });

    it('Stripe vigente: rige su plan', async () => {
        docs['users/u4'] = { subscription: { id: 'sub_4', planId: 'basic', status: 'active' } };
        await revisarCuota('u4');
        expect(planLeido()).toBe('plans/basic');
    });
});
