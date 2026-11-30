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
});
