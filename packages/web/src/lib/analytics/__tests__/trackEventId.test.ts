import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const espejados: Array<Record<string, unknown>> = [];
vi.mock('firebase/functions', () => ({
    getFunctions: () => ({}),
    httpsCallable: () => async (datos: Record<string, unknown>) => { espejados.push(datos); return { data: {} }; },
}));
vi.mock('../config', () => ({ ANALYTICS_CONFIG: { metaPixelId: '123' }, isAnalyticsEnabled: () => true }));
vi.mock('../utm', () => ({ readPersistedUtm: () => ({}) }));

const { track } = await import('../track');
const fbq = vi.fn();

beforeEach(() => { espejados.length = 0; fbq.mockClear(); (window as unknown as { fbq: unknown }).fbq = fbq; });
afterEach(() => { delete (window as unknown as { fbq?: unknown }).fbq; });

describe('track — un solo id para el píxel y el servidor (fase 4)', () => {
    it('el píxel recibe `eventID` y el espejo usa el MISMO id (antes Meta contaba dos)', async () => {
        track('checkout_started', { priceId: 'p' });
        await new Promise((r) => setTimeout(r, 0));
        const idPixel = (fbq.mock.calls[0]![3] as { eventID: string }).eventID;
        expect(idPixel).toMatch(/^evt_/);
        expect(espejados[0]!.eventId).toBe(idPixel);
    });

    it('con el id del servidor y `soloNavegador`: el píxel lo usa y no se espeja', async () => {
        track('register_completed', { metodo: 'correo' }, { eventId: 'alta_u1', soloNavegador: true });
        await new Promise((r) => setTimeout(r, 0));
        expect(fbq).toHaveBeenCalledWith('track', 'CompleteRegistration', expect.anything(), { eventID: 'alta_u1' });
        expect(espejados).toHaveLength(0);
    });
});
