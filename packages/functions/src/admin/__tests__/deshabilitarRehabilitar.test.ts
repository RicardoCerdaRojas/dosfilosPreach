import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Deshabilitar y rehabilitar cuentas (de a una y en lote) frente a Stripe.
 * Antes: sólo se pausaba la primera suscripción `active` del cliente de la
 * raíz (una prueba cobraba al terminar), rehabilitar buscaba `status: 'paused'`
 * (que pausar el cobro nunca pone, así que nunca reanudaba), y el lote no
 * cancelaba un borrado pendiente. Ahora la cuenta cambia primero y el cobro
 * después; nunca se toca una suscripción de otra cuenta (Stripe compartido).
 */

// Stripe simulado con funciones normales (no `vi.fn`: su espía marcaba como
// fallida una promesa rechazada que el código sí atrapa). Imita lo que importa
// de la API: `list` filtra por estado y pagina; una clave de metadata con ''
// se borra.
type Sub = { id: string; status: string; customer: string; pause_collection: unknown; metadata: Record<string, string> };
let subs: Map<string, Sub>;
const llamadas: string[] = [];
let fallaEn: string | null = null;
let fallaUpdateDesde = 0;
let tipoDeFallo: string | undefined;
let tamañoDePagina = 100;
const errorDeStripe = () => Object.assign(new Error('Stripe dice no'), { code: 'rate_limit', type: tipoDeFallo });
const noExiste = () => Object.assign(new Error('No such'), { code: 'resource_missing', type: 'StripeInvalidRequestError' });
const copia = (s: Sub) => ({ ...s, metadata: { ...s.metadata } });

vi.mock('firebase-functions/v2/https', () => ({
    onCall: (_o: unknown, h: unknown) => h,
    HttpsError: class extends Error {
        constructor(public code: string, message: string) { super(message); }
    },
}));
vi.mock('../../config/stripe', () => ({
    stripe: {
        subscriptions: {
            retrieve: async (id: string) => {
                llamadas.push(`retrieve:${id}`);
                if (fallaEn === 'retrieve') throw errorDeStripe();
                const s = subs.get(id);
                if (!s) throw noExiste();
                return copia(s);
            },
            list: async ({ customer, status, starting_after }: { customer: string; status?: string; starting_after?: string }) => {
                llamadas.push(`list:${customer}`);
                if (fallaEn === 'list') throw errorDeStripe();
                // Sin `status`, Stripe omite las canceladas.
                const todas = [...subs.values()].filter((s) => s.customer === customer && (status === 'all' ? true : status ? s.status === status : s.status !== 'canceled'));
                const desde = starting_after ? todas.findIndex((s) => s.id === starting_after) + 1 : 0;
                const pagina = todas.slice(desde, desde + tamañoDePagina);
                return { data: pagina.map(copia), has_more: desde + tamañoDePagina < todas.length };
            },
            update: async (id: string, cambios: { pause_collection: unknown; metadata: Record<string, string> }) => {
                const n = llamadas.filter((l) => l.startsWith('update:')).length;
                llamadas.push(`update:${id}:${cambios.pause_collection === '' ? 'reanudar' : 'pausar'}`);
                if (fallaEn === 'update' && n >= fallaUpdateDesde) throw errorDeStripe();
                const s = subs.get(id)!;
                s.pause_collection = cambios.pause_collection === '' ? null : cambios.pause_collection;
                for (const [k, v] of Object.entries(cambios.metadata ?? {})) {
                    if (v === '') delete s.metadata[k];
                    else s.metadata[k] = v;
                }
                return copia(s);
            },
        },
    },
}));
const auditorias: Array<Record<string, any>> = [];
vi.mock('../auditLog', () => ({ writeAuditLog: (e: Record<string, any>) => { auditorias.push(e); } }));

const docs = new Map<string, Record<string, any>>();
const authDeshabilitada = new Map<string, boolean>();
vi.mock('firebase-admin/firestore', () => ({
    FieldValue: { serverTimestamp: () => '__ahora__', delete: () => '__borrar__' },
}));
vi.mock('firebase-admin', () => {
    const ref = (ruta: string) => ({
        id: ruta.split('/').pop(),
        get: async () => ({ exists: docs.has(ruta), data: () => docs.get(ruta) }),
        update: async (d: Record<string, unknown>) => { docs.set(ruta, { ...docs.get(ruta), ...d }); },
        set: async (d: Record<string, unknown>) => { docs.set(ruta, { ...docs.get(ruta), ...d }); },
    });
    const db = { collection: (c: string) => ({ doc: (id: string) => ref(`${c}/${id}`) }) };
    return {
        firestore: () => db,
        auth: () => ({ updateUser: async (uid: string, d: { disabled: boolean }) => { authDeshabilitada.set(uid, d.disabled); } }),
    };
});

const { pausarCobro, reanudarCobro, MARCA_DE_PAUSA } = await import('../stripeDeLaCuenta');
const { disableUser } = await import('../disableUser');
const { enableUser } = await import('../enableUser');
const { bulkUserAction } = await import('../bulkUserAction');
const llamar = (f: unknown, data: unknown) => (f as (r: unknown) => Promise<any>)({ auth: { uid: 'admin' }, data });

const UID = 'u1';
const sub = (id: string, status: string, customer: string, extra: Partial<Sub> = {}): Sub =>
    ({ id, status, customer, pause_collection: null, metadata: { firebaseUID: UID }, ...extra });
const marcada = (id: string, customer: string) =>
    sub(id, 'active', customer, { pause_collection: { behavior: 'void' }, metadata: { firebaseUID: UID, [MARCA_DE_PAUSA]: 'deshabilitada' } });
const pausada = (id: string) => subs.get(id)!.pause_collection != null;

beforeEach(() => {
    subs = new Map();
    llamadas.length = 0;
    auditorias.length = 0;
    fallaEn = null;
    fallaUpdateDesde = 0;
    tipoDeFallo = undefined;
    tamañoDePagina = 100;
    docs.clear();
    authDeshabilitada.clear();
    docs.set('users/admin', { role: 'super_admin', email: 'a@x.org' });
});

describe('pausarCobro', () => {
    it('pausa toda suscripción viva: también trialing y past_due, la guardada en otro cliente y las del cliente', async () => {
        subs.set('sub_A', sub('sub_A', 'trialing', 'cus_A'));
        subs.set('sub_B', sub('sub_B', 'past_due', 'cus_B'));
        subs.set('sub_vieja', sub('sub_vieja', 'canceled', 'cus_B'));
        const r = await pausarCobro(UID, { stripeCustomerId: 'cus_B', subscription: { stripeCustomerId: 'cus_A', stripeSubscriptionId: 'sub_A' } });
        expect(r.sort()).toEqual(['sub_A', 'sub_B']);
        expect(subs.get('sub_A')!.metadata[MARCA_DE_PAUSA]).toBe('deshabilitada');
        expect(pausada('sub_vieja')).toBe(false);
    });

    it('no toca una suscripción de otra cuenta o de otro negocio en el mismo cliente', async () => {
        subs.set('sub_mia', sub('sub_mia', 'active', 'cus_1'));
        subs.set('sub_otra_cuenta', sub('sub_otra_cuenta', 'active', 'cus_1', { metadata: { firebaseUID: 'otro' } }));
        subs.set('sub_otro_negocio', sub('sub_otro_negocio', 'active', 'cus_1', { metadata: {} }));
        expect(await pausarCobro(UID, { stripeCustomerId: 'cus_1' })).toEqual(['sub_mia']);
        expect(pausada('sub_otra_cuenta')).toBe(false);
        expect(pausada('sub_otro_negocio')).toBe(false);
    });

    it('la guardada por id sin metadata (registro con pago primero) sí se pausa; con OTRO uid, no', async () => {
        subs.set('sub_registro', sub('sub_registro', 'active', 'cus_1', { metadata: {} }));
        subs.set('sub_ajena', sub('sub_ajena', 'active', 'cus_2', { metadata: { firebaseUID: 'otro' } }));
        expect(await pausarCobro(UID, { subscription: { id: 'sub_registro' }, stripeSubscriptionId: 'sub_ajena' })).toEqual(['sub_registro']);
        expect(pausada('sub_ajena')).toBe(false);
    });

    it('recorre todas las páginas del cliente', async () => {
        tamañoDePagina = 2;
        for (const i of [1, 2, 3, 4, 5]) subs.set(`sub_${i}`, sub(`sub_${i}`, 'active', 'cus_1'));
        expect((await pausarCobro(UID, { stripeCustomerId: 'cus_1' })).length).toBe(5);
    });

    it('lo que ya estaba pausado a mano se deja como está y sin marca', async () => {
        subs.set('sub_1', sub('sub_1', 'active', 'cus_1', { pause_collection: { behavior: 'void' } }));
        expect(await pausarCobro(UID, { stripeCustomerId: 'cus_1' })).toEqual([]);
        expect(subs.get('sub_1')!.metadata[MARCA_DE_PAUSA]).toBeUndefined();
    });

    it.each(['retrieve', 'list', 'update'])('un error pasajero de Stripe en %s lanza unavailable', async (donde) => {
        subs.set('sub_1', sub('sub_1', 'active', 'cus_1'));
        fallaEn = donde;
        await expect(pausarCobro(UID, { stripeCustomerId: 'cus_1', subscription: { id: 'sub_1' } })).rejects.toMatchObject({ code: 'unavailable' });
    });

    it('un rechazo que se repetiría igual lanza failed-precondition, no «intenta de nuevo»', async () => {
        subs.set('sub_1', sub('sub_1', 'active', 'cus_1'));
        fallaEn = 'update';
        tipoDeFallo = 'StripeInvalidRequestError';
        await expect(pausarCobro(UID, { stripeCustomerId: 'cus_1' })).rejects.toMatchObject({ code: 'failed-precondition' });
    });

    it('si falla la segunda, el error dice cuál alcanzó a pausar', async () => {
        subs.set('sub_1', sub('sub_1', 'active', 'cus_1'));
        subs.set('sub_2', sub('sub_2', 'active', 'cus_1'));
        fallaEn = 'update';
        fallaUpdateDesde = 1;
        await expect(pausarCobro(UID, { stripeCustomerId: 'cus_1' })).rejects.toThrow(/Alcanzó a cambiar: sub_1/);
    });

    it('una suscripción guardada que Stripe no conoce no bloquea', async () => {
        expect(await pausarCobro(UID, { subscription: { id: 'sub_falso' } })).toEqual([]);
    });
});

describe('reanudarCobro', () => {
    it('reanuda sólo lo que pausó deshabilitar (aunque el estado siga active) y borra la marca', async () => {
        subs.set('sub_mia', marcada('sub_mia', 'cus_1'));
        subs.set('sub_a_mano', sub('sub_a_mano', 'active', 'cus_1', { pause_collection: { behavior: 'void' } }));
        expect(await reanudarCobro(UID, { stripeCustomerId: 'cus_1' })).toEqual(['sub_mia']);
        expect(pausada('sub_mia')).toBe(false);
        expect(subs.get('sub_mia')!.metadata).toEqual({ firebaseUID: UID });
        expect(pausada('sub_a_mano')).toBe(true);
    });

    it('ida y vuelta: deshabilitar y rehabilitar deja el cobro como estaba', async () => {
        subs.set('sub_1', sub('sub_1', 'trialing', 'cus_1'));
        const cuenta = { stripeCustomerId: 'cus_1', subscription: { id: 'sub_1' } };
        await pausarCobro(UID, cuenta);
        expect(pausada('sub_1')).toBe(true);
        await reanudarCobro(UID, cuenta);
        expect(pausada('sub_1')).toBe(false);
        expect(subs.get('sub_1')!.metadata).toEqual({ firebaseUID: UID });
    });
});

describe('disableUser / enableUser', () => {
    it('deshabilitar pausa y rehabilitar reanuda, cancelando el borrado pendiente', async () => {
        docs.set('users/u1', { email: 'p@x.org', stripeCustomerId: 'cus_1', subscription: { id: 'sub_1' } });
        docs.set('account_deletions/u1', { status: 'pending' });
        subs.set('sub_1', sub('sub_1', 'active', 'cus_1'));
        await llamar(disableUser, { userId: 'u1' });
        expect(authDeshabilitada.get('u1')).toBe(true);
        expect(pausada('sub_1')).toBe(true);
        expect(auditorias.at(-1)!.details.pausedSubscriptions).toEqual(['sub_1']);
        await llamar(enableUser, { userId: 'u1' });
        expect(authDeshabilitada.get('u1')).toBe(false);
        expect(pausada('sub_1')).toBe(false);
        expect(docs.get('account_deletions/u1')!.status).toBe('cancelled');
        expect(auditorias.at(-1)!.details.resumedSubscriptions).toEqual(['sub_1']);
    });

    it('si Stripe falla al deshabilitar, el acceso igual se corta, el error lo dice y repetir termina la pausa', async () => {
        docs.set('users/u1', { email: 'p@x.org', stripeCustomerId: 'cus_1' });
        subs.set('sub_1', sub('sub_1', 'active', 'cus_1'));
        fallaEn = 'update';
        await expect(llamar(disableUser, { userId: 'u1' })).rejects.toMatchObject({
            code: 'unavailable',
            message: expect.stringMatching(/^La cuenta quedó deshabilitada, pero Stripe no respondió/),
        });
        expect(authDeshabilitada.get('u1')).toBe(true);
        expect(docs.get('users/u1')!.status).toBe('disabled');
        expect(auditorias.at(-1)!.details.stripeError).toMatch(/Stripe no respondió/);
        fallaEn = null;
        await llamar(disableUser, { userId: 'u1' });
        expect(pausada('sub_1')).toBe(true);
    });

    it('si Stripe falla al rehabilitar, la cuenta queda rehabilitada (uso sin cobro, nunca cobro sin uso)', async () => {
        docs.set('users/u1', { email: 'p@x.org', stripeCustomerId: 'cus_1', status: 'disabled' });
        authDeshabilitada.set('u1', true);
        subs.set('sub_1', marcada('sub_1', 'cus_1'));
        fallaEn = 'update';
        await expect(llamar(enableUser, { userId: 'u1' })).rejects.toThrow(/^La cuenta quedó rehabilitada, pero/);
        expect(authDeshabilitada.get('u1')).toBe(false);
        expect(docs.get('users/u1')!.status).toBe('active');
        expect(pausada('sub_1')).toBe(true);
        fallaEn = null;
        await llamar(enableUser, { userId: 'u1' });
        expect(pausada('sub_1')).toBe(false);
    });
});

describe('bulkUserAction', () => {
    it('el lote rehabilita reanudando el cobro y cancelando el borrado pendiente', async () => {
        docs.set('users/u1', { email: 'p@x.org', subscription: { stripeCustomerId: 'cus_1', stripeSubscriptionId: 'sub_1' } });
        docs.set('account_deletions/u1', { status: 'pending' });
        subs.set('sub_1', sub('sub_1', 'trialing', 'cus_1'));
        const des = await llamar(bulkUserAction, { userIds: ['u1'], action: 'disable' });
        expect(des.ok).toBe(1);
        expect(pausada('sub_1')).toBe(true);
        expect(auditorias.at(-1)!.details.pausedSubscriptions).toEqual({ u1: ['sub_1'] });
        const re = await llamar(bulkUserAction, { userIds: ['u1'], action: 'enable' });
        expect(re.ok).toBe(1);
        expect(pausada('sub_1')).toBe(false);
        expect(docs.get('account_deletions/u1')!.status).toBe('cancelled');
        expect(auditorias.at(-1)!.details.resumedSubscriptions).toEqual({ u1: ['sub_1'] });
    });

    it('un error de Stripe en una cuenta se informa con lo que quedó hecho y el lote sigue', async () => {
        docs.set('users/u1', { email: 'p@x.org', stripeCustomerId: 'cus_1' });
        docs.set('users/u2', { email: 'q@x.org' });
        subs.set('sub_1', sub('sub_1', 'active', 'cus_1'));
        fallaEn = 'update';
        const r = await llamar(bulkUserAction, { userIds: ['u1', 'u2'], action: 'disable' });
        expect(r).toMatchObject({ ok: 1, failed: 1 });
        expect(r.results[0].error).toMatch(/^La cuenta quedó deshabilitada, pero/);
        expect(authDeshabilitada.get('u1')).toBe(true);
        expect(authDeshabilitada.get('u2')).toBe(true);
        expect(auditorias.at(-1)!.details.failures).toEqual([{ userId: 'u1', error: r.results[0].error }]);
    });
});
