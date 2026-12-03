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
        doc: (ruta: string) => ({ ruta, get: async () => snap(ruta) }),
        // Transacción en serie: cada llamada lee y escribe sin intercalarse.
        runTransaction: async (fn: (tx: unknown) => unknown) => fn({
            get: async (r: { ruta: string }) => snap(r.ruta),
            set: (r: { ruta: string }, d: Record<string, unknown>) => {
                const previo = Number(docs[r.ruta]?.queriesUsed ?? 0);
                docs[r.ruta] = { ...(docs[r.ruta] ?? {}), ...d, queriesUsed: previo + Number(d.queriesUsed) };
            },
        }),
    };
    return { getFirestore: () => db, FieldValue: { increment: (n: number) => n } };
});

const { revisarCuota, reservarConsulta, periodoActual } = await import('../cuotaDeConsultas');

const PLANES = { 'plans/esencial': { limits: { queriesPerMonth: 20 } }, 'plans/basic': { limits: { queriesPerMonth: 500 } }, 'plans/pro': { limits: { queriesPerMonth: 2000 } } };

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
        expect(planLeido()).toBe('plans/esencial');
    });

    it('Pro moroso desde hace meses: rige el esencial, y con el mes gastado no consulta', async () => {
        docs['users/u2'] = { subscription: { id: 'sub_1', planId: 'pro', status: 'past_due', lastPaymentError: { attemptedAt: new Date('2026-04-07') } } };
        const periodo = new Date().toISOString().slice(0, 7);
        docs[`users/u2/usage_counters/${periodo}`] = { queriesUsed: 25 };
        const motivo = await revisarCuota('u2');
        expect(planLeido()).toBe('plans/esencial');
        expect(motivo).toMatch(/20 consultas/);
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

    it('fase 1: si `plans/esencial` aún no existe, rige `free` en vez de bloquear', async () => {
        delete docs['plans/esencial'];
        docs['plans/free'] = { limits: { queriesPerMonth: 50 } };
        docs['users/u5'] = {};
        expect(await revisarCuota('u5')).toBeNull();
        expect(leidos.filter((r) => r.startsWith('plans/'))).toEqual(['plans/esencial', 'plans/free']);
    });
});

describe('reservarConsulta (fase 2): revisa y suma en la misma transacción', () => {
    it('esencial: 20 reservas pasan, la 21 se corta y no suma', async () => {
        docs['users/u1'] = { trial: { fin: new Date(Date.now() - 864e5) } };
        const ruta = `users/u1/usage_counters/${periodoActual()}`;
        docs[ruta] = { queriesUsed: 18 };
        expect(await reservarConsulta('u1')).toBeNull();
        expect(await reservarConsulta('u1')).toBeNull();
        expect(await reservarConsulta('u1')).toMatch(/20 consultas/);
        expect(docs[ruta]!.queriesUsed).toBe(20);
    });
});
