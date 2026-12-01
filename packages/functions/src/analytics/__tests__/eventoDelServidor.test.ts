import { beforeEach, describe, expect, it, vi } from 'vitest';

const escritos: Array<{ id: string; data: Record<string, unknown> }> = [];
const meta: Array<Record<string, unknown>> = [];
let firestoreFalla = false;
let metaFalla = false;
vi.mock('firebase-admin/firestore', () => ({
    getFirestore: () => ({ collection: () => ({ doc: (id: string) => ({ set: async (data: Record<string, unknown>) => { if (firestoreFalla) throw new Error('caída'); escritos.push({ id, data }); } }) }) }),
    FieldValue: { serverTimestamp: () => 'ahora' },
}));
vi.mock('../metaCapi', () => ({
    dispatchToMetaCapi: async (d: Record<string, unknown>) => { if (metaFalla) throw new Error('Meta caída'); meta.push(d); },
    hashEmail: (e: string) => `hash(${e})`,
}));

const { registrarEventoDelServidor } = await import('../eventoDelServidor');
beforeEach(() => { escritos.length = 0; meta.length = 0; firestoreFalla = false; metaFalla = false; });

describe('registrarEventoDelServidor', () => {
    it('guarda en funnel_events con su id estable y lo manda a Meta con el correo cifrado', async () => {
        await registrarEventoDelServidor({ eventId: 'alta_u1', eventName: 'register_completed', userId: 'u1', email: 'Ana@X.org', props: { metodo: 'correo' } });
        expect(escritos[0]).toMatchObject({ id: 'alta_u1', data: { eventName: 'register_completed', userId: 'u1', origen: 'servidor', props: { metodo: 'correo' } } });
        expect(meta[0]).toMatchObject({ eventId: 'alta_u1', eventName: 'register_completed', hashedEmail: 'hash(Ana@X.org)' });
    });

    it('si Firestore falla no rompe a quien llama, y Meta igual recibe el evento', async () => {
        firestoreFalla = true;
        await expect(registrarEventoDelServidor({ eventId: 'e', eventName: 'trial_started', userId: 'u1' })).resolves.toBeUndefined();
        expect(meta).toHaveLength(1);
        expect(meta[0]).not.toHaveProperty('hashedEmail');
    });

    it('REVISIÓN: si Meta falla, tampoco rompe (el alta y el pago siguen)', async () => {
        metaFalla = true;
        await expect(registrarEventoDelServidor({ eventId: 'e2', eventName: 'payment_succeeded', userId: 'u1' })).resolves.toBeUndefined();
        expect(escritos).toHaveLength(1);
    });

    it('pasa la IP y el navegador del alta a Meta', async () => {
        await registrarEventoDelServidor({ eventId: 'e3', eventName: 'register_completed', userId: 'u1', ip: '1.2.3.4', userAgent: 'Mozilla' });
        expect(meta[0]).toMatchObject({ ip: '1.2.3.4', userAgent: 'Mozilla' });
    });
});
