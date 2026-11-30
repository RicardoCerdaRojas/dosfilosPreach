import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SermonEntity } from '@dosfilos/domain';

const repo = vi.hoisted(() => ({ findById: vi.fn(), findVersionsOf: vi.fn(), updateScheduledDate: vi.fn() }));
vi.mock('@dosfilos/infrastructure', () => ({
    FirebaseSermonRepository: class {
        findById = repo.findById;
        findVersionsOf = repo.findVersionsOf;
        updateScheduledDate = repo.updateScheduledDate;
    },
    AnalyticsService: class {},
}));
vi.mock('firebase/firestore', () => ({ doc: vi.fn(), getDoc: vi.fn(), getFirestore: vi.fn(), setDoc: vi.fn() }));

import { SermonService } from '../SermonService';

const s = (o: object) => SermonEntity.create({ userId: 'u1', title: 'El Dios que persigue', content: 'Texto.', status: 'published', ...o } as never);
const raiz = s({ id: 'r', createdAt: new Date(2026, 0, 1) });
const v2 = s({ id: 'v2', versionOf: 'r', createdAt: new Date(2026, 5, 1) });
const v3 = s({ id: 'v3', versionOf: 'r', createdAt: new Date(2026, 2, 1) });

beforeEach(() => Object.values(repo).forEach((f) => f.mockReset()));

describe('familia de versiones del detalle (fase 4): una consulta propia, no la lista entera', () => {
    it('abriendo el original: él y sus versiones, de la más vieja a la más nueva; no relee el original', async () => {
        repo.findVersionsOf.mockResolvedValue([v2, v3]);
        const f = await new SermonService().getVersionFamily(raiz);
        expect(repo.findVersionsOf).toHaveBeenCalledWith('u1', 'r');
        expect(repo.findById).not.toHaveBeenCalled();
        expect(f.root.id).toBe('r');
        expect(f.versions.map((v) => v.id)).toEqual(['v3', 'v2']);
    });

    it('abriendo una versión: busca el original y la familia de él', async () => {
        repo.findById.mockResolvedValue(raiz);
        repo.findVersionsOf.mockResolvedValue([v2, v3]);
        const f = await new SermonService().getVersionFamily(v2);
        expect(repo.findById).toHaveBeenCalledWith('r');
        expect(repo.findVersionsOf).toHaveBeenCalledWith('u1', 'r');
        expect(f.root.id).toBe('r');
    });

    it('si el original ya no existe, queda el abierto como raíz y sin repetirse', async () => {
        repo.findById.mockResolvedValue(null);
        repo.findVersionsOf.mockResolvedValue([v2, v3]);
        const f = await new SermonService().getVersionFamily(v2);
        expect(f.root.id).toBe('v2');
        expect(f.versions.map((v) => v.id)).toEqual(['v3']);
    });

    it('la fecha de predicación se escribe sola (fase 3.1)', async () => {
        const d = new Date(2026, 11, 6);
        await new SermonService().setScheduledDate('r', d);
        expect(repo.updateScheduledDate).toHaveBeenCalledWith('r', d);
    });
});
