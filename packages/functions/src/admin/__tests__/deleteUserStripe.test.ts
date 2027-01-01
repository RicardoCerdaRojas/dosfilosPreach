import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Borrar una cuenta desde el panel deja Stripe sin nada que cobre ANTES de
 * borrar los datos. Antes sólo se miraba `stripeCustomerId` en la raíz y un
 * error de Stripe no detenía el borrado: la suscripción de una cuenta del
 * registro con pago primero siguió cobrando después de borrarla.
 */

// Funciones normales, no `vi.fn`: el espía de vitest marcaba como fallida una
// promesa rechazada que el código sí atrapa.
type Impl = (id: string) => Promise<unknown>;
const llamadas: string[] = [];
let retrieveImpl: Impl;
let cancelImpl: Impl;
let delImpl: Impl;
const borrados: string[] = [];

vi.mock('firebase-functions/v2/https', () => ({
    onCall: (_o: unknown, h: unknown) => h,
    HttpsError: class extends Error {
        constructor(public code: string, message: string) { super(message); }
    },
}));
vi.mock('../../config/stripe', () => ({
    stripe: {
        subscriptions: {
            retrieve: (id: string) => { llamadas.push(`retrieve:${id}`); return retrieveImpl(id); },
            cancel: (id: string) => { llamadas.push(`cancel:${id}`); return cancelImpl(id); },
        },
        customers: { del: (id: string) => { llamadas.push(`del:${id}`); return delImpl(id); } },
    },
}));
const auditorias: Array<Record<string, any>> = [];
vi.mock('../auditLog', () => ({ writeAuditLog: (p: Record<string, any>) => { auditorias.push(p); } }));

let cuenta: Record<string, any> | undefined;
vi.mock('firebase-admin', () => {
    const doc = (id: string) => ({
        id,
        get: async () => (id === 'admin'
            ? { exists: true, data: () => ({ role: 'super_admin', email: 'a@x.org' }) }
            : { exists: !!cuenta, data: () => cuenta }),
    });
    const db = {
        collection: (nombre: string) => ({
            doc,
            where: (_campo: string, _op: string, uid: string) => ({
                get: async () => ({ docs: [{ data: () => ({ revocado: null }), ref: { update: async () => { borrados.push(`corta:${nombre}:${uid}`); } } }] }),
            }),
        }),
        recursiveDelete: async (ref: { id: string }) => { borrados.push(`firestore:${ref.id}`); },
    };
    return {
        firestore: () => db,
        auth: () => ({ deleteUser: async (uid: string) => { borrados.push(`auth:${uid}`); } }),
    };
});

const { stripeGuardadoDe, cerrarStripeDeLaCuenta, deleteUser } = await import('../deleteUser');
const borrar = (userId: string) => (deleteUser as unknown as (r: unknown) => Promise<unknown>)({ auth: { uid: 'admin' }, data: { userId } });
const noExiste = () => Object.assign(new Error('No such'), { code: 'resource_missing' });
const limite = () => Object.assign(new Error('Too many requests'), { code: 'rate_limit' });

beforeEach(() => {
    llamadas.length = 0;
    borrados.length = 0;
    auditorias.length = 0;
    retrieveImpl = async () => ({ status: 'active' });
    cancelImpl = async () => ({});
    delImpl = async () => ({});
    cuenta = undefined;
});

describe('stripeGuardadoDe', () => {
    it('junta los clientes de la raíz y del anidado, y la suscripción de cualquiera de sus campos', () => {
        expect(stripeGuardadoDe({ stripeCustomerId: 'cus_B', subscription: { stripeCustomerId: 'cus_A', stripeSubscriptionId: 'sub_A' } }))
            .toEqual({ clientes: ['cus_B', 'cus_A'], suscripciones: ['sub_A'], ignorados: [] });
        expect(stripeGuardadoDe({ stripeCustomerId: 'cus_1', subscription: { id: 'sub_1' } })).toEqual({ clientes: ['cus_1'], suscripciones: ['sub_1'], ignorados: [] });
        expect(stripeGuardadoDe({ stripeCustomerId: 'cus_1', subscription: { stripeCustomerId: 'cus_1' } })).toEqual({ clientes: ['cus_1'], suscripciones: [], ignorados: [] });
        expect(stripeGuardadoDe({ stripeSubscriptionId: 'sub_raiz' })).toEqual({ clientes: [], suscripciones: ['sub_raiz'], ignorados: [] });
        expect(stripeGuardadoDe(undefined)).toEqual({ clientes: [], suscripciones: [], ignorados: [] });
    });

    it('un valor que no es id de Stripe no tapa al válido de otro campo, y queda anotado', () => {
        expect(stripeGuardadoDe({ stripeSubscriptionId: 'sub_raiz', subscription: { stripeSubscriptionId: 'in_raro', id: 'sub_x' } }))
            .toEqual({ clientes: [], suscripciones: ['sub_x', 'sub_raiz'], ignorados: ['in_raro'] });
    });
});

describe('cerrarStripeDeLaCuenta', () => {
    it('cancela la suscripción guardada aunque viva en OTRO cliente que el de la raíz, y borra los dos clientes', async () => {
        const r = await cerrarStripeDeLaCuenta({ stripeCustomerId: 'cus_B', subscription: { stripeCustomerId: 'cus_A', stripeSubscriptionId: 'sub_A' } });
        expect(llamadas).toEqual(['retrieve:sub_A', 'cancel:sub_A', 'del:cus_B', 'del:cus_A']);
        expect(r).toEqual({ clientesBorrados: ['cus_B', 'cus_A'], suscripcionesCanceladas: ['sub_A'] });
    });

    it.each(['trialing', 'past_due', 'unpaid', 'paused', 'incomplete'])('una suscripción %s también se cancela', async (status) => {
        retrieveImpl = async () => ({ status });
        await cerrarStripeDeLaCuenta({ subscription: { id: 'sub_1' } });
        expect(llamadas).toEqual(['retrieve:sub_1', 'cancel:sub_1']);
    });

    it('un reintento tras una falla a medias termina el trabajo', async () => {
        const cuentaA = { stripeCustomerId: 'cus_1', subscription: { id: 'sub_1' } };
        delImpl = async () => { throw limite(); };
        await expect(cerrarStripeDeLaCuenta(cuentaA)).rejects.toMatchObject({ code: 'unavailable' });
        // Stripe ya canceló la suscripción en el primer intento.
        retrieveImpl = async () => ({ status: 'canceled' });
        delImpl = async () => ({});
        llamadas.length = 0;
        expect(await cerrarStripeDeLaCuenta(cuentaA)).toEqual({ clientesBorrados: ['cus_1'], suscripcionesCanceladas: [] });
        expect(llamadas).toEqual(['retrieve:sub_1', 'del:cus_1']);
    });

    it('«no existe» también al cancelar, y con la forma `raw.code`', async () => {
        cancelImpl = async () => { throw Object.assign(new Error('No such'), { raw: { code: 'resource_missing' } }); };
        delImpl = async () => { throw Object.assign(new Error('No such'), { raw: { code: 'resource_missing' } }); };
        expect(await cerrarStripeDeLaCuenta({ stripeCustomerId: 'cus_1', subscription: { id: 'sub_1' } }))
            .toEqual({ clientesBorrados: [], suscripcionesCanceladas: [] });
    });

    it('una suscripción ya cancelada no se vuelve a cancelar', async () => {
        retrieveImpl = async () => ({ status: 'canceled' });
        await cerrarStripeDeLaCuenta({ stripeCustomerId: 'cus_1', subscription: { id: 'sub_1' } });
        expect(llamadas).toEqual(['retrieve:sub_1', 'del:cus_1']);
    });

    it('lo que Stripe no conoce (id falso, cliente ya borrado) no bloquea', async () => {
        retrieveImpl = async () => { throw noExiste(); };
        delImpl = async () => { throw noExiste(); };
        const r = await cerrarStripeDeLaCuenta({ stripeCustomerId: 'cus_x', subscription: { id: 'sub_falso' } });
        expect(r).toEqual({ clientesBorrados: [], suscripcionesCanceladas: [] });
    });

    it('cualquier otro error de Stripe al leer o cancelar la suscripción lanza', async () => {
        retrieveImpl = async () => { throw limite(); };
        await expect(cerrarStripeDeLaCuenta({ subscription: { id: 'sub_1' } })).rejects.toMatchObject({ code: 'unavailable' });
        retrieveImpl = async () => ({ status: 'active' });
        cancelImpl = async () => { throw limite(); };
        await expect(cerrarStripeDeLaCuenta({ subscription: { id: 'sub_1' } })).rejects.toMatchObject({ code: 'unavailable' });
    });

    it('cualquier otro error de Stripe al borrar el cliente lanza', async () => {
        delImpl = async () => { throw limite(); };
        await expect(cerrarStripeDeLaCuenta({ stripeCustomerId: 'cus_1' })).rejects.toMatchObject({ code: 'unavailable' });
    });

    it('sin nada de Stripe no llama a Stripe', async () => {
        await cerrarStripeDeLaCuenta({ subscription: { planId: 'pro', status: 'active' } });
        expect(llamadas).toEqual([]);
    });
});

describe('deleteUser (el flujo completo)', () => {
    it('Stripe antes que los datos; con todo bien borra Firestore y Auth y lo audita', async () => {
        cuenta = { email: 'p@x.org', subscription: { stripeCustomerId: 'cus_A', stripeSubscriptionId: 'sub_A', planId: 'pro' } };
        await borrar('u1');
        expect(llamadas).toEqual(['retrieve:sub_A', 'cancel:sub_A', 'del:cus_A']);
        expect(borrados).toEqual(['corta:mcp_grants:u1', 'firestore:u1', 'auth:u1']);
        expect(auditorias[0]!.details).toMatchObject({ hadStripeCustomer: true, stripeCustomersDeleted: ['cus_A'], canceledSubscriptions: ['sub_A'] });
    });

    it('si Stripe falla, no borra nada y el error llega al admin tal cual', async () => {
        cuenta = { stripeCustomerId: 'cus_1', subscription: { id: 'sub_1' } };
        cancelImpl = async () => { throw limite(); };
        await expect(borrar('u1')).rejects.toMatchObject({ code: 'unavailable' });
        expect(borrados).toEqual([]);
        expect(auditorias).toEqual([]);
    });
});
