import { describe, it, expect, vi } from 'vitest';

const callable = vi.hoisted(() => vi.fn());
vi.mock('firebase/functions', () => ({ getFunctions: vi.fn(), httpsCallable: () => callable }));

import { FirebaseSermonRepository } from '../FirebaseSermonRepository';

describe('resumen de la lista — cuántas veces se predicó (fase 2.6)', () => {
    it('REGRESIÓN: el resumen trae timesPreached aunque no traiga el historial', async () => {
        callable.mockResolvedValue({ data: { sermons: [
            { id: 's1', userId: 'u1', title: 'La huida de Jonás', status: 'published', createdAt: Date.UTC(2026, 0, 1), updatedAt: Date.UTC(2026, 0, 2), timesPreached: 2 },
            { id: 's2', userId: 'u1', title: 'Sin predicar aún', status: 'draft', createdAt: Date.UTC(2026, 0, 1), updatedAt: Date.UTC(2026, 0, 2) },
        ] } });
        const [a, b] = await new FirebaseSermonRepository().findSummariesByUserId('u1');
        expect(a!.timesPreached).toBe(2);
        expect(a!.preachingHistory).toEqual([]);
        expect(b!.timesPreached).toBeUndefined();
    });

    it('trae el día de la última predicación (fase 3.4)', async () => {
        callable.mockResolvedValue({ data: { sermons: [
            { id: 's1', userId: 'u1', title: 'La huida de Jonás', status: 'published', timesPreached: 1, lastPreachedAt: Date.UTC(2026, 10, 29, 15) },
            { id: 's2', userId: 'u1', title: 'Sin predicar aún', status: 'draft' },
        ] } });
        const [a, b] = await new FirebaseSermonRepository().findSummariesByUserId('u1');
        expect(a!.lastPreachedAt?.getTime()).toBe(Date.UTC(2026, 10, 29, 15));
        expect(b!.lastPreachedAt).toBeUndefined();
    });

    it('REGRESIÓN (3.7): un resumen, aun cambiado, no se guarda (borraría el texto)', async () => {
        callable.mockResolvedValue({ data: { sermons: [
            { id: 's2', userId: 'u1', title: 'Un borrador sin texto en el resumen', status: 'draft' },
        ] } });
        const [r] = await new FirebaseSermonRepository().findSummariesByUserId('u1');
        expect(r!.isSummary).toBe(true);
        const cambiado = r!.update({ title: 'Otro título para el borrador' }).enableSharing();
        expect(cambiado.isSummary).toBe(true);
        const repo = new FirebaseSermonRepository();
        await expect(repo.update(cambiado)).rejects.toThrow(/resumen/);
        await expect(repo.create(cambiado)).rejects.toThrow(/resumen/);
    });
});
