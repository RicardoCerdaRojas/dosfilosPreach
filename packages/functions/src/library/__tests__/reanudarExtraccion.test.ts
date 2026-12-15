import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «Reanudar» descuenta la pausa: el libro que esperó horas a que se recargara
 * el saldo no puede decir «Procesando hace 9 h» ni proyectar lo que falta con
 * ese reloj. Se prueba lo que el callable ESCRIBE: el inicio corrido en el
 * recurso y la pausa sumada en la ficha de la corrida.
 */
const ts = (iso: string) => ({ toDate: () => new Date(iso) });
let recurso: Record<string, unknown>;
const actualizaciones: Array<Record<string, unknown>> = [];
const fichas: Array<Record<string, unknown>> = [];

const refRecurso = {
    get: async () => ({ exists: true, data: () => recurso }),
};
vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('firebase-admin/firestore', () => ({
    getFirestore: () => ({
        collection: () => ({ doc: () => refRecurso }),
        doc: () => ({ set: async (d: Record<string, unknown>) => { fichas.push(d); } }),
        runTransaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({
            get: async () => ({ data: () => recurso }),
            update: (_ref: unknown, patch: Record<string, unknown>) => { actualizaciones.push(patch); },
        }),
    }),
    FieldValue: { serverTimestamp: () => 'latido', increment: (n: number) => ({ inc: n }) },
}));
vi.mock('firebase-admin/storage', () => ({
    getStorage: () => ({ bucket: () => ({ file: () => ({ exists: async () => [true] }) }) }),
}));
vi.mock('../encolarRango', () => ({ encolarRango: async () => undefined }));
vi.mock('../fichaDeCorrida', () => ({ cerrarFicha: async () => undefined, rutaDeFicha: (id: string) => `fichas/${id}` }));

const { reanudarExtraccion } = await import('../reanudarExtraccion');
const reanudar = () => (reanudarExtraccion as unknown as (r: unknown) => Promise<unknown>)({
    auth: { uid: 'pastor', token: {} },
    data: { resourceId: 'libro-1' },
});

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T12:00:00Z'));
    actualizaciones.length = 0;
    fichas.length = 0;
    // Empezó a las 2:00, el último tramo avanzó a las 3:00 y se cortó sin saldo.
    recurso = {
        userId: 'pastor',
        textExtractionStatus: 'failed',
        extractionFailureReason: 'sin-saldo',
        extractionRunId: 'corrida-1',
        paginasPorTanda: 12,
        extractionProgress: { totalPaginas: 200, ultimoRango: '25-36' },
        processingStartedAt: ts('2026-12-15T02:00:00Z'),
        extractionHeartbeatAt: ts('2026-12-15T03:00:00Z'),
    };
});
afterEach(() => { vi.useRealTimers(); });

describe('reanudarExtraccion — la pausa no cuenta', () => {
    it('corre el inicio del recurso por la pausa: «Procesando hace» mide 1 h de trabajo, no 10', async () => {
        await expect(reanudar()).resolves.toMatchObject({ reanudado: true, desde: 25 });
        const patch = actualizaciones[0]!;
        expect(patch.textExtractionStatus).toBe('processing');
        expect((patch.processingStartedAt as Date).toISOString()).toBe('2026-12-15T11:00:00.000Z');
    });

    it('suma la pausa a la ficha, para que la duración de la corrida la descuente', async () => {
        await reanudar();
        expect(fichas[0]).toMatchObject({ outcome: 'running', pausaMs: { inc: 9 * 3600_000 } });
    });

    it('sin inicio guardado no inventa uno', async () => {
        delete recurso.processingStartedAt;
        await reanudar();
        expect(actualizaciones[0]).not.toHaveProperty('processingStartedAt');
    });
});
