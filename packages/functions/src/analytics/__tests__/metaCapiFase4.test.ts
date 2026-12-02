import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dispatchToMetaCapi, PIXEL_DE_META } from '../metaCapi';

const enviados: Array<{ url: string; cuerpo: { data: Array<Record<string, unknown>> }; conTiempo: boolean }> = [];
beforeEach(() => {
    process.env.META_PIXEL_ID = 'px';
    process.env.META_CAPI_ACCESS_TOKEN = 'tok';
    enviados.length = 0;
    vi.stubGlobal('fetch', async (url: string, init: { body: string; signal?: unknown }) => {
        enviados.push({ url, cuerpo: JSON.parse(init.body), conTiempo: !!init.signal });
        return new Response('{}', { status: 200 });
    });
});
afterEach(() => { vi.unstubAllGlobals(); delete process.env.META_PIXEL_ID; delete process.env.META_CAPI_ACCESS_TOKEN; });

const base = { eventId: 'e1', timestampMs: 1_765_000_000_000, sourceUrl: null, ip: null, userAgent: null, customData: {} };
const evento = () => enviados[0]!.cuerpo.data[0]!;

describe('dispatchToMetaCapi (fase 4)', () => {
    it('elegir plan es `Subscribe`; el cobro es `Purchase`; el registro va como evento propio', async () => {
        await dispatchToMetaCapi({ ...base, eventName: 'checkout_completed' });
        await dispatchToMetaCapi({ ...base, eventName: 'payment_succeeded' });
        await dispatchToMetaCapi({ ...base, eventName: 'register_started' });
        expect(enviados.map((e) => e.cuerpo.data[0]!.event_name)).toEqual(['Subscribe', 'Purchase', 'register_started']);
    });

    it('sin navegador (webhook) es `system_generated`; con user agent, `website`', async () => {
        await dispatchToMetaCapi({ ...base, eventName: 'payment_succeeded' });
        expect(evento().action_source).toBe('system_generated');
        enviados.length = 0;
        await dispatchToMetaCapi({ ...base, eventName: 'register_completed', userAgent: 'Mozilla', ip: '1.2.3.4' });
        expect(evento().action_source).toBe('website');
        expect(evento().user_data).toMatchObject({ client_user_agent: 'Mozilla', client_ip_address: '1.2.3.4' });
    });

    it('con tiempo máximo: nunca demora un alta o un webhook', async () => {
        await dispatchToMetaCapi({ ...base, eventName: 'trial_started' });
        expect(enviados[0]!.conTiempo).toBe(true);
    });

    it('el token viene del secreto; el píxel, si no hay variable, es el público del sitio', async () => {
        delete process.env.META_PIXEL_ID;
        await dispatchToMetaCapi({ ...base, eventName: 'trial_started' });
        expect(PIXEL_DE_META).toBe('860436937085301');
        expect(enviados[0]!.url).toContain(`/${PIXEL_DE_META}/events`);
    });

    it('sin token no manda nada', async () => {
        delete process.env.META_CAPI_ACCESS_TOKEN;
        await dispatchToMetaCapi({ ...base, eventName: 'trial_started' });
        expect(enviados).toHaveLength(0);
    });
});
