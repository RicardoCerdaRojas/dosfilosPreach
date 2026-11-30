import { describe, it, expect, vi, beforeEach } from 'vitest';
import { InvalidSermonStatusTransitionError, SermonEntity, sermonContentFingerprint } from '@dosfilos/domain';

const repo = vi.hoisted(() => ({ findById: vi.fn(), update: vi.fn() }));
vi.mock('@dosfilos/infrastructure', () => ({
    FirebaseSermonRepository: class {
        findById = repo.findById;
        update = repo.update;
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

describe('SermonService — el estado cambia solo con sus acciones (fase 2.1)', () => {
    it('volver a borrador, archivar y desarchivar', async () => {
        const svc = new SermonService();
        repo.findById.mockResolvedValue(sermon({ status: 'published', publishedAt: new Date('2026-01-01') }));
        expect((await svc.changeSermonStatus('s1', 'unpublish')).status).toBe('draft');
        expect((await svc.changeSermonStatus('s1', 'archive')).status).toBe('archived');
        repo.findById.mockResolvedValue(sermon({ status: 'archived', publishedAt: new Date('2026-01-01') }));
        expect((await svc.changeSermonStatus('s1', 'unarchive')).status).toBe('published');
    });

    it('una acción que la tabla no permite no escribe', async () => {
        repo.findById.mockResolvedValue(sermon({ status: 'archived' }));
        await expect(new SermonService().changeSermonStatus('s1', 'unpublish')).rejects.toBeInstanceOf(InvalidSermonStatusTransitionError);
        await expect(new SermonService().publishSermon('s1')).rejects.toBeInstanceOf(InvalidSermonStatusTransitionError);
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('REGRESIÓN: guardar con otro estado ya no lo cambia (antes el selector lo escribía directo)', async () => {
        repo.findById.mockResolvedValue(sermon({ status: 'published', publishedAt: new Date() }));
        await expect(new SermonService().updateSermon('s1', { content: 'x', status: 'archived' })).rejects.toThrow(/Archivar/);
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('el estado guardado o el que había al abrir se ignoran: no es un pedido', async () => {
        repo.findById.mockResolvedValue(sermon({ status: 'published', publishedAt: new Date() }));
        const svc = new SermonService();
        expect((await svc.updateSermon('s1', { content: 'Uno.', status: 'published' })).status).toBe('published');
        // Otro lado lo publicó mientras el editor tenía «Borrador»: se guarda el texto y sigue publicado.
        const s = await svc.updateSermon('s1', { content: 'Dos.', status: 'draft' }, {
            expected: { title: 'La huida', content: 'Jonás huye.', bibleReferences: [], tags: [], category: '', authorName: '', status: 'draft' } as never,
        });
        expect(s.content).toBe('Dos.');
        expect(s.status).toBe('published');
    });
});

describe('SermonService.saveWizardRendering — el asistente deja su huella (fase 2.2)', () => {
    const campos = { title: 'Título del asistente', content: 'Texto del asistente.', bibleReferences: ['Jonás 1:1-3'], tags: ['huida'] };

    it('escribe el texto y la huella, sin tocar el resto de wizardProgress', async () => {
        repo.findById.mockResolvedValue(sermon({ wizardProgress: { currentStep: 3, passage: 'Jonás 1', lastSaved: new Date() } }));
        const s = await new SermonService().saveWizardRendering('s1', campos);
        expect(s.content).toBe('Texto del asistente.');
        expect(s.wizardProgress?.renderedFingerprint).toBe(sermonContentFingerprint('Texto del asistente.'));
        expect(s.wizardProgress?.passage).toBe('Jonás 1');
    });

    it('«Conservar»: ni texto ni título ni huella; sí pasajes y etiquetas', async () => {
        repo.findById.mockResolvedValue(sermon({ content: 'Corregido.', wizardProgress: { currentStep: 3, lastSaved: new Date() } }));
        const s = await new SermonService().saveWizardRendering('s1', campos, { keepContent: true });
        expect(s.content).toBe('Corregido.');
        expect(s.title).toBe('La huida');
        expect(s.wizardProgress?.renderedFingerprint).toBeUndefined();
        expect(s.bibleReferences).toEqual(['Jonás 1:1-3']);
    });
});
