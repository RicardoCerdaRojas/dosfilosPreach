import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SermonEditConflictError, SermonEntity, sermonEditableSnapshot } from '@dosfilos/domain';

const repo = vi.hoisted(() => ({ findById: vi.fn(), update: vi.fn(), appendPreachingLog: vi.fn() }));
vi.mock('@dosfilos/infrastructure', () => ({
    FirebaseSermonRepository: class {
        findById = repo.findById;
        update = repo.update;
        appendPreachingLog = repo.appendPreachingLog;
    },
    AnalyticsService: class {},
}));
vi.mock('firebase/firestore', () => ({ doc: vi.fn(), getDoc: vi.fn(), getFirestore: vi.fn(), setDoc: vi.fn() }));

import { SermonService } from '../SermonService';

const sermon = (over: object = {}) =>
    SermonEntity.create({ id: 's1', userId: 'u1', title: 'La huida', content: 'Jonás huye.', status: 'draft', ...over } as never);

beforeEach(() => {
    Object.values(repo).forEach((f) => f.mockReset());
    repo.update.mockImplementation(async (s: SermonEntity) => s);
});

describe('SermonService.updateSermon — no pisar otra versión (fase 1)', () => {
    it('REGRESIÓN: si el mismo campo cambió en el servidor, no guarda y dice cuál', async () => {
        const abierto = sermonEditableSnapshot(sermon());
        repo.findById.mockResolvedValue(sermon({ status: 'published', content: 'Jonás huye. Y vuelve.' }));
        const e = await new SermonService().updateSermon('s1', { content: 'mío', status: 'draft' }, { expected: abierto }).catch((x) => x);
        expect(e).toBeInstanceOf(SermonEditConflictError);
        expect(e.fields).toEqual(['content']);
        expect(e.current.content).toBe('Jonás huye. Y vuelve.');
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('REGRESIÓN: publicado en la tablet + texto corregido aquí → guarda el texto y SIGUE publicado', async () => {
        repo.findById.mockResolvedValue(sermon({ status: 'published', title: 'Título de la tablet' }));
        const s = await new SermonService().updateSermon(
            's1',
            { title: 'La huida', content: 'Jonás huye. Corregido.', status: 'draft', tags: [] },
            { expected: sermonEditableSnapshot(sermon()) },
        );
        expect(s.content).toBe('Jonás huye. Corregido.');
        expect(s.status).toBe('published');
        expect(s.title).toBe('Título de la tablet');
    });

    it('«Guardar lo mío igual» (force) gana en lo que choca, pero no pisa lo que no toqué', async () => {
        repo.findById.mockResolvedValue(sermon({ status: 'published', content: 'De la tablet.' }));
        const s = await new SermonService().updateSermon(
            's1',
            { content: 'mío', status: 'draft' },
            { expected: sermonEditableSnapshot(sermon()), force: true },
        );
        expect(s.content).toBe('mío');
        expect(s.status).toBe('published');
    });

    it('igual a lo que se abrió: guarda', async () => {
        repo.findById.mockResolvedValue(sermon({ tutorSessionId: 'sesion' }));
        const s = await new SermonService().updateSermon('s1', { content: 'mío' }, { expected: sermonEditableSnapshot(sermon()) });
        expect(s.content).toBe('mío');
        expect(s.tutorSessionId).toBe('sesion');
    });

    it('sin `expected` (guardar igual) no compara', async () => {
        repo.findById.mockResolvedValue(sermon({ content: 'otro' }));
        await new SermonService().updateSermon('s1', { content: 'mío' });
        expect(repo.update).toHaveBeenCalledTimes(1);
    });

    it('demasiado grande: un mensaje que el pastor entiende', async () => {
        repo.findById.mockResolvedValue(sermon());
        repo.update.mockRejectedValue(new Error('Document cannot be written because its size (1,100,321 bytes) exceeds the maximum allowed size of 1,048,576 bytes.'));
        const e = await new SermonService().updateSermon('s1', { content: 'x' }).catch((x) => x);
        expect(e.message).toMatch(/demasiado grande.*1 MB/);
    });
});

describe('SermonService.logPreaching', () => {
    it('REGRESIÓN: agrega en el servidor, no reescribe la lista', async () => {
        const log = { date: new Date(2026, 10, 29), location: 'Iglesia', durationMinutes: 40 };
        await new SermonService().logPreaching('s1', log);
        expect(repo.appendPreachingLog).toHaveBeenCalledWith('s1', log);
        expect(repo.update).not.toHaveBeenCalled();
        expect(repo.findById).not.toHaveBeenCalled();
    });
});
