import { describe, expect, it, vi } from 'vitest';

vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('../../../config/appCheckOptions', () => ({ appCheckCallableOptions: () => ({}) }));
const { enParalelo, CONCURRENCIA } = await import('../tagDoctrineLevels');

/** Niveles doctrinales en paralelo (2026-12-05): de una en una, 196 secciones rozaban los 9 minutos. */
describe('enParalelo', () => {
    it('procesa todo, sin pasar de n a la vez', async () => {
        let enCurso = 0;
        let maximo = 0;
        const hechos: number[] = [];
        await enParalelo(Array.from({ length: 30 }, (_, i) => i), 8, async (i) => {
            enCurso++; maximo = Math.max(maximo, enCurso);
            await new Promise((r) => setTimeout(r, 2));
            hechos.push(i); enCurso--;
        });
        expect(hechos.sort((a, b) => a - b)).toEqual(Array.from({ length: 30 }, (_, i) => i));
        expect(maximo).toBe(8);
        expect(CONCURRENCIA).toBe(8);
    });

    it('lista vacía o menos elementos que n', async () => {
        const tarea = vi.fn(async () => undefined);
        await enParalelo([], 8, tarea);
        await enParalelo([1, 2], 8, tarea);
        expect(tarea).toHaveBeenCalledTimes(2);
    });
});
