import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * El alta en el servidor (relanzamiento, fase 1): prueba completa de 30 días
 * desde que el correo está verificado, una por correo (normalizado), con sus
 * baldes en la misma transacción, y una sola vez.
 */
const docs = new Map<string, Record<string, unknown>>();
const BORRAR = '__borrar__';

vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('../../config/appCheckOptions', () => ({ appCheckCallableOptions: () => ({}) }));
const eventos: Array<{ eventId: string; eventName: string; props?: Record<string, unknown> }> = [];
vi.mock('../../analytics/eventoDelServidor', () => ({ registrarEventoDelServidor: async (d: { eventId: string; eventName: string }) => { eventos.push(d); } }));
vi.mock('firebase-admin/firestore', () => {
    const leer = (d: Record<string, unknown> | undefined, campo: string) =>
        campo.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], d);
    return {
        getFirestore: () => ({
            collection: (c: string) => ({ doc: (id: string) => ({ ruta: `${c}/${id}` }) }),
            runTransaction: async (fn: (tx: unknown) => unknown) => fn({
                get: async (r: { ruta: string }) => {
                    const d = docs.get(r.ruta);
                    return { exists: d !== undefined, get: (campo: string) => leer(d, campo) };
                },
                set: (r: { ruta: string }, d: Record<string, unknown>) => { docs.set(r.ruta, d); },
                update: (r: { ruta: string }, d: Record<string, unknown>) => {
                    const actual = { ...(docs.get(r.ruta) ?? {}) };
                    for (const [k, v] of Object.entries(d)) { if (v === BORRAR) delete actual[k]; else actual[k] = v; }
                    docs.set(r.ruta, actual);
                },
            }),
        }),
        FieldValue: { serverTimestamp: () => '__ahora__', delete: () => BORRAR },
        Timestamp: { fromDate: (d: Date) => ({ toDate: () => d }) },
    };
});

const { crearCuentaEnPrueba, hashDeCorreo, normalizarCorreo } = await import('../crearCuentaEnPrueba');
type Resp = { creada: boolean; prueba: boolean; finDePrueba: string | null };
const alta = (uid: string, email: string, verificado = true, data: Record<string, unknown> = {}) =>
    (crearCuentaEnPrueba as unknown as (r: unknown) => Promise<Resp>)(
        { auth: { uid, token: { email, email_verified: verificado, name: 'Juan Pérez' } }, data });
const saldo = (uid: string) => docs.get(`users/${uid}`)?.processingBalance as Record<string, number> | undefined;

beforeEach(() => { docs.clear(); eventos.length = 0; });

describe('crearCuentaEnPrueba', () => {
    it('correo verificado: perfil con 30 días de prueba y sus baldes en el mismo documento', async () => {
        const antes = Date.now();
        const r = await alta('u1', 'Pastor@Iglesia.org', true, { displayName: 'Ana', locale: 'en', planSugerido: 'pro' });
        expect(r).toMatchObject({ creada: true, prueba: true });
        const perfil = docs.get('users/u1')!;
        expect(perfil).toMatchObject({ email: 'Pastor@Iglesia.org', displayName: 'Ana', preferredLanguage: 'en', planSugerido: 'pro', status: 'active' });
        const fin = (perfil.trial as { fin: { toDate(): Date } }).fin.toDate().getTime();
        expect(fin - antes).toBeGreaterThanOrEqual(30 * 864e5 - 1000);
        expect(fin - antes).toBeLessThan(30 * 864e5 + 60_000);
        expect(saldo('u1')).toMatchObject({ planStandardPages: 1000, planPremiumPages: 100, planExegesisUsd: 6, standardPagesAvailable: 1000, exegesisUsdAvailable: 6, packExegesisUsd: 0 });
        expect(perfil).not.toHaveProperty('subscription');
        expect(docs.get(`pruebas_usadas/${hashDeCorreo('pastor@iglesia.org')}`)).toEqual({ creadaEn: '__ahora__' });
    });

    it('REVISIÓN: sin verificar el correo no hay prueba ni baldes; la prueba llega al verificarlo', async () => {
        const r1 = await alta('u1', 'ana@iglesia.org', false);
        expect(r1).toMatchObject({ creada: true, prueba: false });
        expect(docs.get('users/u1')).toMatchObject({ pruebaPendiente: true });
        expect(docs.get('users/u1')).not.toHaveProperty('trial');
        expect(saldo('u1')).toBeUndefined();

        const r2 = await alta('u1', 'ana@iglesia.org', true);
        expect(r2).toMatchObject({ creada: false, prueba: true });
        expect(docs.get('users/u1')).not.toHaveProperty('pruebaPendiente');
        expect(saldo('u1')!.planExegesisUsd).toBe(6);
    });

    it('REVISIÓN (alta): llamarla de nuevo con la prueba vigente NO recarga los baldes', async () => {
        await alta('u1', 'ana@iglesia.org');
        (docs.get('users/u1')!.processingBalance as Record<string, number>).planExegesisUsd = 0.5;
        const r = await alta('u1', 'ana@iglesia.org');
        expect(r).toMatchObject({ creada: false, prueba: true });
        expect(saldo('u1')!.planExegesisUsd).toBe(0.5);
    });

    it('una cuenta vieja (sin `pruebaPendiente`) no se regala una prueba llamando a esto', async () => {
        docs.set('users/u1', { email: 'x@y.org' });
        const r = await alta('u1', 'x@y.org');
        expect(r).toMatchObject({ creada: false, prueba: false });
        expect(docs.get('users/u1')).toEqual({ email: 'x@y.org' });
    });

    it('una prueba por correo, normalizado: +etiqueta y los puntos de Gmail no dan otra', async () => {
        await alta('u1', 'ana.perez@gmail.com');
        const r = await alta('u2', ' A.N.A.Perez+otra@GoogleMail.com ');
        expect(r).toMatchObject({ creada: true, prueba: false, finDePrueba: null });
        expect(docs.get('users/u2')).not.toHaveProperty('trial');
        expect(docs.get('users/u2')).not.toHaveProperty('pruebaPendiente');
    });

    it('un plan sugerido desconocido no se guarda; sin nombre usa el de la cuenta', async () => {
        await alta('u3', 'z@y.org', true, { planSugerido: 'enterprise' });
        expect(docs.get('users/u3')).not.toHaveProperty('planSugerido');
        expect(docs.get('users/u3')!.displayName).toBe('Juan Pérez');
    });

    it('sin sesión no hay alta', async () => {
        await expect((crearCuentaEnPrueba as unknown as (r: unknown) => Promise<unknown>)({ data: {} })).rejects.toThrow();
    });
});

describe('normalizarCorreo', () => {
    it('Gmail: sin puntos, sin etiqueta, un solo dominio; otros dominios: sin etiqueta y conservan los puntos', () => {
        expect(normalizarCorreo('A.Na+x@googlemail.com')).toBe('ana@gmail.com');
        expect(normalizarCorreo('juan.perez+tp@iglesia.org')).toBe('juan.perez@iglesia.org');
        expect(normalizarCorreo('  Mixto@Dominio.ORG ')).toBe('mixto@dominio.org');
    });
});

describe('crearCuentaEnPrueba — hitos del embudo (fase 4)', () => {
    it('alta verificada: `register_completed` y `trial_started`, con ids estables', async () => {
        await alta('u1', 'ana@iglesia.org');
        expect(eventos.map((e) => [e.eventId, e.eventName])).toEqual([['alta_u1', 'register_completed'], ['prueba_u1', 'trial_started']]);
        expect(eventos[0]!.props).toMatchObject({ metodo: 'correo', verificado: true });
    });

    it('sin verificar: solo el alta; la prueba se registra al verificar, una vez', async () => {
        await alta('u1', 'ana@iglesia.org', false);
        expect(eventos.map((e) => e.eventName)).toEqual(['register_completed']);
        await alta('u1', 'ana@iglesia.org', true);
        await alta('u1', 'ana@iglesia.org', true);
        expect(eventos.map((e) => e.eventName)).toEqual(['register_completed', 'trial_started']);
    });

    it('perfil existente: ningún evento', async () => {
        docs.set('users/u1', { email: 'x@y.org' });
        await alta('u1', 'x@y.org');
        expect(eventos).toHaveLength(0);
    });
});
