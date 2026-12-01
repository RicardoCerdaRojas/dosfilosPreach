import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SermonEntity } from '@dosfilos/domain';

const repo = vi.hoisted(() => ({ findById: vi.fn(), findVersionsOf: vi.fn(), updateScheduledDate: vi.fn(), updateBibleReferences: vi.fn(), update: vi.fn(), addTag: vi.fn(), updateVersionLabel: vi.fn() }));
vi.mock('@dosfilos/infrastructure', () => ({
    FirebaseSermonRepository: class {
        findById = repo.findById;
        findVersionsOf = repo.findVersionsOf;
        updateScheduledDate = repo.updateScheduledDate;
        updateBibleReferences = repo.updateBibleReferences;
        update = repo.update;
        addTag = repo.addTag;
        updateVersionLabel = repo.updateVersionLabel;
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

    it('REGRESIÓN (revisión): un original borrado da «sin permiso»; la familia igual se arma', async () => {
        repo.findById.mockRejectedValue(new Error('Missing or insufficient permissions.'));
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

    it('el pasaje desde el detalle: solo ese campo, sin vacíos ni repetidos; vacío no escribe (fase 4)', async () => {
        await new SermonService().setBibleReferences('r', [' Jonás  1:1-3 ', '', 'Jonás 1:1-3', 'Mateo 12:41']);
        expect(repo.updateBibleReferences).toHaveBeenCalledWith('r', ['Jonás 1:1-3', 'Mateo 12:41']);
        await expect(new SermonService().setBibleReferences('r', ['  '])).rejects.toThrow();
        expect(repo.updateBibleReferences).toHaveBeenCalledTimes(1);
    });

    it('etiquetar en lote: agrega sin repetir; vacía no escribe (fase 6.4)', async () => {
        repo.findById.mockResolvedValue(s({ id: 'r', tags: ['gracia'] }));
        repo.addTag.mockReset().mockResolvedValue(undefined);
        await new SermonService().addTagToSermon('r', ' misión ');
        // Solo ese campo: no reescribe el sermón entero.
        expect(repo.addTag).toHaveBeenCalledWith('r', 'misión');
        expect(repo.update).not.toHaveBeenCalled();
        await new SermonService().addTagToSermon('r', 'gracia');
        await new SermonService().addTagToSermon('r', '  ');
        expect(repo.addTag).toHaveBeenCalledTimes(1);
    });

    it('la ocasión se escribe sola; vacía, null', async () => {
        repo.updateVersionLabel.mockReset().mockResolvedValue(undefined);
        await new SermonService().setVersionLabel('r', '  Retiro  ');
        await new SermonService().setVersionLabel('r', '   ');
        expect(repo.updateVersionLabel.mock.calls).toEqual([['r', 'Retiro'], ['r', null]]);
    });
});

