import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * El chat de Tutores revisa la cuota del mes también en el servidor (fase 1 del
 * relanzamiento): antes el tope vivía solo en el navegador.
 */
let motivo: string | null = null;
const genai = vi.fn();

vi.mock('firebase-functions/v2/https', () => ({ onRequest: (_o: unknown, h: unknown) => h }));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ verifyIdToken: async () => ({ uid: 'u1' }) }) }));
vi.mock('firebase-admin/app-check', () => ({ getAppCheck: () => ({ verifyToken: async () => ({}) }) }));
let cuenta: Record<string, unknown> = { subscription: { planId: 'pro', status: 'active' } };
vi.mock('firebase-admin', () => ({ firestore: () => ({ collection: () => ({ doc: () => ({ get: async () => ({ data: () => cuenta }) }) }) }) }));
vi.mock('@google/genai', () => ({ GoogleGenAI: vi.fn(() => { genai(); throw new Error('no debería llamarse'); }) }));
vi.mock('../../llm/llmUsageRecorder', () => ({ recordLlmUsage: async () => {} }));
vi.mock('../../llm/llmCost', () => ({ LLM_PRICING: { 'modelo-rapido': {} } }));
vi.mock('../../llm/modelCatalog', () => ({ MODEL_FAST: 'modelo-rapido' }));
vi.mock('../../shared/rateLimit', () => ({ consumeRateLimitToken: async () => true }));
vi.mock('../../library/consulta/cuotaDeConsultas', () => ({ revisarCuota: async () => motivo }));

const { facultyChatStream } = await import('../facultyChatStream');

function llamar(body: Record<string, unknown>) {
    const res: Record<string, unknown> & { estado?: number; cuerpo?: unknown } = {};
    Object.assign(res, {
        status: (n: number) => { res.estado = n; return res; },
        json: (b: unknown) => { res.cuerpo = b; return res; },
        setHeader: () => {}, flushHeaders: () => {}, write: () => {}, end: () => {},
    });
    process.env.GEMINI_API_KEY = 'clave-de-prueba';
    process.env.FUNCTIONS_EMULATOR = 'true';
    return (facultyChatStream as unknown as (q: unknown, r: unknown) => Promise<void>)(
        { method: 'POST', headers: { authorization: 'Bearer token' }, body }, res).then(() => res);
}

beforeEach(() => { motivo = null; genai.mockClear(); cuenta = { subscription: { planId: 'pro', status: 'active' } }; });

describe('facultyChatStream — cuota en el servidor', () => {
    it('sin cuota: 403 `cuota-agotada` con el motivo, y no se llama al modelo', async () => {
        motivo = 'Alcanzaste tu límite de 20 consultas este mes.';
        const res = await llamar({ message: 'hola', feature: 'facultyChat' });
        expect(res.estado).toBe(403);
        expect(res.cuerpo).toEqual({ error: motivo, code: 'cuota-agotada', feature: 'facultyChat' });
        expect(genai).not.toHaveBeenCalled();
    });

    it('otro uso del stream (no es una consulta de Tutores) no se corta por la cuota', async () => {
        motivo = 'sin cuota';
        const res = await llamar({ message: 'hola', feature: 'sermonGenerator' });
        expect(res.estado).not.toBe(403);
        expect(genai).toHaveBeenCalled();
    });

    it('REVISIÓN: en el esencial, otro uso del stream se pausa (cambiar la etiqueta no salta la cuota)', async () => {
        cuenta = {};
        const res = await llamar({ message: 'hola', feature: 'sermon.generateDraft' });
        expect(res.estado).toBe(403);
        expect(res.cuerpo).toMatchObject({ code: 'funcion-pausada' });
        expect(genai).not.toHaveBeenCalled();
    });

    it('con cuota, sigue al modelo', async () => {
        const res = await llamar({ message: 'hola' });
        expect(res.estado).not.toBe(403);
        expect(genai).toHaveBeenCalled();
    });
});
