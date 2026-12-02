import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * El navegador no escribe hitos del servidor ni pisa eventos (revisión
 * adversarial, fase 4): antes cualquiera fingía un pago en el tablero.
 */
const docs = new Map<string, Record<string, unknown>>();
const meta: unknown[] = [];
vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('../../config/appCheckOptions', () => ({ appCheckCallableOptions: () => ({}) }));
vi.mock('../metaCapi', () => ({ dispatchToMetaCapi: async (d: unknown) => { meta.push(d); } }));
vi.mock('firebase-admin/firestore', () => ({
    getFirestore: () => ({ collection: () => ({ doc: (id: string) => ({
        create: async (d: Record<string, unknown>) => { if (docs.has(id)) throw Object.assign(new Error('existe'), { code: 6 }); docs.set(id, d); },
    }) }) }),
    FieldValue: { serverTimestamp: () => 'ahora' },
}));

const { trackFunnelEvent, esIdDeNavegador } = await import('../trackFunnelEvent');
const llamar = (data: Record<string, unknown>) =>
    (trackFunnelEvent as unknown as (r: unknown) => Promise<{ ok: boolean }>)({ auth: { uid: 'u1' }, data, rawRequest: { headers: {} } });

beforeEach(() => { docs.clear(); meta.length = 0; });

describe('trackFunnelEvent — integridad del embudo', () => {
    it('un evento normal del navegador se guarda y va a Meta', async () => {
        await llamar({ eventId: 'evt_1765000000000_abc123', eventName: 'landing_view' });
        expect(docs.has('evt_1765000000000_abc123')).toBe(true);
        expect(meta).toHaveLength(1);
    });

    it('no acepta ids del servidor (pisaría el alta o el pago de otro)', async () => {
        for (const eventId of ['alta_otro', 'prueba_otro', 'checkout_cs_1', 'x']) {
            await expect(llamar({ eventId, eventName: 'landing_view' })).rejects.toMatchObject({ code: 'invalid-argument' });
        }
        expect(docs.size).toBe(0);
    });

    it('no acepta los hitos que solo registra el servidor (fingir un pago)', async () => {
        for (const eventName of ['checkout_completed', 'register_completed', 'trial_started', 'payment_succeeded']) {
            await expect(llamar({ eventId: 'evt_1765000000000_zz', eventName })).rejects.toMatchObject({ code: 'permission-denied' });
        }
        expect(docs.size).toBe(0);
        expect(meta).toHaveLength(0);
    });

    it('un id repetido no pisa ni se repite en Meta', async () => {
        await llamar({ eventId: 'evt_1765000000000_abc', eventName: 'landing_view' });
        await llamar({ eventId: 'evt_1765000000000_abc', eventName: 'scroll_depth' });
        expect(docs.get('evt_1765000000000_abc')!.eventName).toBe('landing_view');
        expect(meta).toHaveLength(1);
    });

    it('la forma del id del navegador', () => {
        expect(esIdDeNavegador('evt_1765000000000_k3j9a2bc')).toBe(true);
        expect(esIdDeNavegador('evt_1765000000000_K3J')).toBe(false);
    });
});
