import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase/auth', () => ({ getAuth: () => ({ currentUser: { getIdToken: async () => 'token' } }) }));
vi.mock('firebase/app-check', () => ({ getToken: async () => ({ token: 'ac' }) }));
vi.mock('../../config/firebase', () => ({ appCheck: {} }));
vi.mock('../prompts/geminiMultiAgentPrompts', () => ({ buildSystemInstruction: () => 'sistema' }));

const { SseMultiAgentService } = await import('../SseMultiAgentService');
const agente = { id: 'a', name: 'Tutor' } as never;

afterEach(() => { vi.unstubAllGlobals(); });

describe('SseMultiAgentService — cuota cortada en el servidor (fase 1)', () => {
    it('403 `cuota-agotada`: error «CuotaAgotada» con el motivo para el pastor', async () => {
        vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: 'Alcanzaste tu límite de 20 consultas este mes.', code: 'cuota-agotada' }), { status: 403 }));
        const svc = new SseMultiAgentService('https://x');
        await expect(svc.sendMessageStream(agente, [], 'hola', () => {})).rejects.toMatchObject({
            name: 'CuotaAgotada', message: 'Alcanzaste tu límite de 20 consultas este mes.',
        });
    });

    it('otro 403 (App Check) sigue siendo un error común', async () => {
        vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: 'Invalid App Check token' }), { status: 403 }));
        const svc = new SseMultiAgentService('https://x');
        await expect(svc.sendMessageStream(agente, [], 'hola', () => {})).rejects.toMatchObject({ name: 'Error' });
    });
});
