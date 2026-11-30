import { describe, it, expect } from 'vitest';
import { SermonEntity } from '../../entities/Sermon';
import { sermonContentFingerprint } from '../sermonWizardRendering';
import {
    InvalidSermonStatusTransitionError,
    sermonStatusActions,
    sermonStatusActionTo,
    sermonStatusAfter,
} from '../sermonStatus';

describe('tabla de transiciones del sermón (fase 2.1)', () => {
    it('cada estado ofrece solo sus acciones', () => {
        expect(sermonStatusActions('draft')).toEqual(['publish', 'archive']);
        expect(sermonStatusActions('working')).toEqual(['publish', 'archive']);
        expect(sermonStatusActions('published')).toEqual(['unpublish', 'archive']);
        expect(sermonStatusActions('archived')).toEqual(['unarchive']);
    });

    it('a dónde lleva cada acción', () => {
        expect(sermonStatusAfter({ status: 'draft', publishedAt: undefined }, 'publish')).toBe('published');
        expect(sermonStatusAfter({ status: 'published', publishedAt: new Date() }, 'unpublish')).toBe('draft');
        expect(sermonStatusAfter({ status: 'published', publishedAt: new Date() }, 'archive')).toBe('archived');
        expect(sermonStatusAfter({ status: 'draft', publishedAt: undefined }, 'archive')).toBe('archived');
    });

    it('desarchivar vuelve a publicado solo si alguna vez se publicó', () => {
        expect(sermonStatusAfter({ status: 'archived', publishedAt: new Date() }, 'unarchive')).toBe('published');
        expect(sermonStatusAfter({ status: 'archived', publishedAt: undefined }, 'unarchive')).toBe('draft');
    });

    it('REGRESIÓN: de publicado a publicado, o de archivado a borrador directo, no se puede', () => {
        expect(() => sermonStatusAfter({ status: 'published', publishedAt: new Date() }, 'publish')).toThrow(InvalidSermonStatusTransitionError);
        expect(() => sermonStatusAfter({ status: 'archived', publishedAt: undefined }, 'unpublish')).toThrow(InvalidSermonStatusTransitionError);
        expect(() => sermonStatusAfter({ status: 'archived', publishedAt: undefined }, 'archive')).toThrow(InvalidSermonStatusTransitionError);
        expect(() => sermonStatusAfter({ status: 'draft', publishedAt: undefined }, 'unarchive')).toThrow(InvalidSermonStatusTransitionError);
    });

    it('elegir un estado en el selector es pedir su acción, o nada', () => {
        expect(sermonStatusActionTo({ status: 'draft', publishedAt: undefined }, 'published')).toBe('publish');
        expect(sermonStatusActionTo({ status: 'published', publishedAt: new Date() }, 'draft')).toBe('unpublish');
        expect(sermonStatusActionTo({ status: 'archived', publishedAt: new Date() }, 'published')).toBe('unarchive');
        expect(sermonStatusActionTo({ status: 'archived', publishedAt: new Date() }, 'draft')).toBeNull();
        expect(sermonStatusActionTo({ status: 'archived', publishedAt: undefined }, 'published')).toBeNull();
    });
});

describe('SermonEntity: publicar en el mismo sermón (D2)', () => {
    const base = { id: 's1', userId: 'u1', title: 'Jonás 1:1-3', content: '', status: 'draft' as const };
    const wizardDraft = {
        title: 'La huida',
        introduction: 'Intro.',
        body: [{ point: 'I. Huye', content: 'Texto del punto.' }],
        conclusion: 'Fin.',
    };

    it('sin texto propio arma el texto desde el borrador del asistente y anota la publicación', () => {
        const ahora = new Date('2026-11-30T12:00:00Z');
        const s = SermonEntity.create({ ...base, wizardProgress: { currentStep: 3, draft: wizardDraft, publishCount: 1 } } as never).publish(ahora);
        expect(s.id).toBe('s1');
        expect(s.status).toBe('published');
        expect(s.publishedAt).toEqual(ahora);
        expect(s.content).toContain('I. Huye');
        expect(s.content).toContain('Texto del punto.');
        expect(s.wizardProgress?.lastPublishedAt).toEqual(ahora);
        expect(s.wizardProgress?.publishCount).toBe(2);
        expect(s.wizardProgress?.draft).toEqual(wizardDraft);
        // REGRESIÓN (revisión): deja la huella del texto que armó.
        expect(s.wizardProgress?.renderedFingerprint).toBe(sermonContentFingerprint(s.content));
    });

    it('con texto propio publica ese texto, no el del asistente', () => {
        const s = SermonEntity.create({ ...base, content: 'Lo que escribió el pastor.', wizardProgress: { currentStep: 3, draft: wizardDraft } } as never).publish();
        expect(s.content).toBe('Lo que escribió el pastor.');
        expect(s.wizardProgress?.renderedFingerprint).toBeUndefined();
    });

    it('sin asistente no inventa `wizardProgress`', () => {
        const s = SermonEntity.create({ ...base, content: 'Texto.' } as never).publish();
        expect(s.wizardProgress).toBeUndefined();
    });

    it('sin texto y sin asistente no se puede publicar', () => {
        expect(() => SermonEntity.create(base as never).publish()).toThrow(/contenido/);
    });

    it('desarchivar vuelve a publicado lo que estaba publicado al archivarse', () => {
        const pub = SermonEntity.create({ ...base, content: 'Texto.' } as never).publish(new Date('2026-01-01T00:00:00Z'));
        expect(pub.archive().unarchive().status).toBe('published');
    });

    it('REGRESIÓN (revisión): despublicar, archivar y desarchivar NO lo republica sin revisiones', () => {
        const pub = SermonEntity.create({ ...base, content: 'Texto.', wizardProgress: { currentStep: 3 } } as never).publish(new Date('2026-01-01T00:00:00Z'));
        const borrador = pub.unpublish();
        expect(borrador.status).toBe('draft');
        expect(borrador.publishedAt).toBeUndefined();
        expect(borrador.wizardProgress?.lastPublishedAt).toEqual(new Date('2026-01-01T00:00:00Z'));
        expect(borrador.archive().unarchive().status).toBe('draft');
        expect(SermonEntity.create({ ...base, content: 'x' } as never).archive().unarchive().status).toBe('draft');
    });

    it('REGRESIÓN: archivar un borrador vacío del asistente ya no falla', () => {
        const s = SermonEntity.create({ ...base, wizardProgress: { currentStep: 1 } } as never);
        expect(s.archive().status).toBe('archived');
    });
});
