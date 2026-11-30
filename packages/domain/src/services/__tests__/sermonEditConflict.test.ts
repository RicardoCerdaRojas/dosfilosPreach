import { describe, it, expect } from 'vitest';
import { isDocumentTooLargeError, mergeSermonEdit, sermonEditConflicts, sermonEditableSnapshot } from '../sermonEditConflict';

const base = sermonEditableSnapshot({ title: 'T', content: 'C', bibleReferences: ['Juan 3:16'], tags: ['fe'], category: undefined, authorName: 'Pastor', status: 'draft' });

describe('sermonEditConflicts', () => {
    it('igual → sin conflicto; vacío, null y undefined son lo mismo', () => {
        expect(sermonEditConflicts({ ...base, category: '' }, base)).toEqual([]);
        expect(sermonEditConflicts({ ...base, category: null }, { ...base, category: undefined })).toEqual([]);
    });

    it('REGRESIÓN: publicado en otro lado es conflicto (antes este editor lo devolvía a borrador sin aviso)', () => {
        expect(sermonEditConflicts({ ...base, status: 'published' }, base)).toEqual(['status']);
    });

    it('nombra cada campo del editor que cambió, en orden', () => {
        expect(sermonEditConflicts({ ...base, content: 'otro', title: 'otro', tags: ['fe', 'gracia'] }, base)).toEqual(['title', 'content', 'tags']);
        expect(sermonEditConflicts({ ...base, bibleReferences: ['Juan 3:17'] }, base)).toEqual(['bibleReferences']);
    });

    it('campos que el editor no escribe no cuentan (la sesión del tutor, el historial)', () => {
        expect(sermonEditConflicts({ ...base, tutorSessionId: 'x', preachingHistory: [1] } as never, base)).toEqual([]);
    });
});

describe('mergeSermonEdit — tres vías', () => {
    it('manda solo lo que cambié; choca solo si el mismo campo cambió en los dos lados a cosas distintas', () => {
        const server = { ...base, status: 'published', title: 'Otro' };
        expect(mergeSermonEdit(base, server, { ...base, content: 'mío' })).toEqual({ changed: ['content'], conflicts: [] });
        expect(mergeSermonEdit(base, server, { ...base, title: 'Mío' })).toEqual({ changed: ['title'], conflicts: ['title'] });
        // Los dos pusieron lo mismo: no es conflicto.
        expect(mergeSermonEdit(base, server, { ...base, title: 'Otro' })).toEqual({ changed: ['title'], conflicts: [] });
    });

    it('el autor vacío del editor equivale al «Pastor» de relleno; no es un cambio', () => {
        expect(mergeSermonEdit(base, base, { ...base, authorName: null }).changed).toEqual([]);
    });

    it('solo cuenta lo que vino: un campo ausente no es «lo cambié a vacío»', () => {
        expect(mergeSermonEdit(base, base, { content: 'mío' }).changed).toEqual(['content']);
    });
});

describe('isDocumentTooLargeError', () => {
    it('reconoce el rechazo de Firestore por tamaño', () => {
        expect(isDocumentTooLargeError(new Error('Document cannot be written because its size (1,100,321 bytes) exceeds the maximum allowed size of 1,048,576 bytes.'))).toBe(true);
        expect(isDocumentTooLargeError(new Error('permission-denied'))).toBe(false);
        expect(isDocumentTooLargeError(undefined)).toBe(false);
    });
});
