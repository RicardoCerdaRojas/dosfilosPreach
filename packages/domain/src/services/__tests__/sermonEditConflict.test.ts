import { describe, it, expect } from 'vitest';
import { isDocumentTooLargeError, sermonEditConflicts, sermonEditableSnapshot } from '../sermonEditConflict';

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

describe('isDocumentTooLargeError', () => {
    it('reconoce el rechazo de Firestore por tamaño', () => {
        expect(isDocumentTooLargeError(new Error('Document cannot be written because its size (1,100,321 bytes) exceeds the maximum allowed size of 1,048,576 bytes.'))).toBe(true);
        expect(isDocumentTooLargeError(new Error('permission-denied'))).toBe(false);
        expect(isDocumentTooLargeError(undefined)).toBe(false);
    });
});
