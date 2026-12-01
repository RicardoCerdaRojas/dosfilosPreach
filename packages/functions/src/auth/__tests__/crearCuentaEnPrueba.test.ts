import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * El alta en el servidor (relanzamiento, fase 1): prueba completa de 30 días,
 * una por correo, idempotente, y los baldes de la prueba en el plan.
 */
const docs = new Map<string, Record<string, unknown>>();
const baldes: Array<[string, string, number]> = [];

vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('../../config/appCheckOptions', () => ({ appCheckCallableOptions: () => ({}) }));
vi.mock('../../library/processingBalance', () => ({
    setPlanQuotaAdmin: async (uid: string, modo: string, n: number) => { baldes.push([uid, modo, n]); },
    setExegesisPlanQuotaAdmin: async (uid: string, usd: number) => { baldes.push([uid, 'exegesis', usd]); },
}));
vi.mock('firebase-admin/firestore', () => {
    const ref = (ruta: string) => ({ ruta });
    const snap = (ruta: string) => {
        const d = docs.get(ruta);
        return { exists: d !== undefined, get: (campo: string) => campo.split('.').reduce<any>((o, k) => o?.[k], d) };
    };
    return {
        getFirestore: () => ({
            collection: (c: string) => ({ doc: (id: string) => ref(`${c}/${id}`) }),
            runTransaction: async (fn: (tx: unknown) => unknown) => fn({
                get: async (r: { ruta: string }) => snap(r.ruta),
                set: (r: { ruta: string }, d: Record<string, unknown>) => { docs.set(r.ruta, d); },
            }),
        }),
        FieldValue: { serverTimestamp: () => '__ahora__' },
        Timestamp: { fromDate: (d: Date) => ({ toDate: () => d }) },
    };
});

const { crearCuentaEnPrueba, hashDeCorreo } = await import('../crearCuentaEnPrueba');
const alta = (uid: string, email: string, data: Record<string, unknown> = {}) =>
    (crearCuentaEnPrueba as unknown as (r: unknown) => Promise<{ creada: boolean; prueba: boolean; finDePrueba: string | null }>)(
        { auth: { uid, token: { email, name: 'Juan Pérez' } }, data });

beforeEach(() => { docs.clear(); baldes.length = 0; });

describe('crearCuentaEnPrueba', () => {
    it('cuenta nueva: perfil con 30 días de prueba, correo marcado y baldes de la prueba', async () => {
        const antes = Date.now();
        const r = await alta('u1', 'Pastor@Iglesia.org', { displayName: 'Ana', locale: 'en', planSugerido: 'pro' });
        expect(r).toMatchObject({ creada: true, prueba: true });
        const perfil = docs.get('users/u1')!;
        expect(perfil).toMatchObject({ email: 'Pastor@Iglesia.org', displayName: 'Ana', preferredLanguage: 'en', planSugerido: 'pro', status: 'active' });
        const fin = (perfil.trial as { fin: { toDate(): Date } }).fin.toDate().getTime();
        expect(fin - antes).toBeGreaterThanOrEqual(30 * 864e5 - 1000);
        expect(fin - antes).toBeLessThan(30 * 864e5 + 60_000);
        expect(perfil).not.toHaveProperty('subscription');
        expect(docs.has(`pruebas_usadas/${hashDeCorreo('pastor@iglesia.org')}`)).toBe(true);
        expect(baldes).toEqual([['u1', 'standard', 1000], ['u1', 'premium', 100], ['u1', 'exegesis', 6]]);
    });

    it('una prueba por correo: el mismo correo en otra cuenta nace en el esencial, sin baldes', async () => {
        await alta('u1', 'pastor@iglesia.org');
        baldes.length = 0;
        const r = await alta('u2', '  PASTOR@iglesia.org ');
        expect(r).toMatchObject({ creada: true, prueba: false, finDePrueba: null });
        expect(docs.get('users/u2')).not.toHaveProperty('trial');
        expect(baldes).toHaveLength(0);
    });

    it('idempotente: si el perfil existe no lo toca ni da baldes', async () => {
        docs.set('users/u1', { email: 'x@y', subscription: { planId: 'pro', status: 'active' } });
        const r = await alta('u1', 'x@y');
        expect(r.creada).toBe(false);
        expect(docs.get('users/u1')).toEqual({ email: 'x@y', subscription: { planId: 'pro', status: 'active' } });
        expect(baldes).toHaveLength(0);
    });

    it('un plan sugerido desconocido no se guarda; sin nombre usa el de la cuenta', async () => {
        await alta('u3', 'z@y', { planSugerido: 'enterprise' });
        expect(docs.get('users/u3')).not.toHaveProperty('planSugerido');
        expect(docs.get('users/u3')!.displayName).toBe('Juan Pérez');
    });

    it('sin sesión no hay alta', async () => {
        await expect((crearCuentaEnPrueba as unknown as (r: unknown) => Promise<unknown>)({ data: {} })).rejects.toThrow();
    });
});
