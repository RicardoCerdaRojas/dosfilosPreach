import { describe, it, expect } from 'vitest';
import { cleanEditorContent, hasUnsavedChanges, sermonFormValues } from '../sermonFormState';

describe('sermonFormState', () => {
    const base = sermonFormValues({ title: 'Un título', content: 'Texto.', bibleReferences: ['Juan 3:16'], tags: ['fe'], status: 'draft' });

    it('vacíos como cadena vacía, no undefined (si no, «sin guardar» al abrir)', () => {
        expect(sermonFormValues({ title: 'x', category: null, authorName: undefined })).toMatchObject({ category: '', authorName: '' });
        expect(sermonFormValues(undefined).status).toBe('draft');
    });

    it('igual a lo guardado → nada sin guardar; espacios al final del texto no cuentan', () => {
        expect(hasUnsavedChanges({ ...base }, base)).toBe(false);
        expect(hasUnsavedChanges({ ...base, content: 'Texto.\n\n' }, base)).toBe(false);
    });

    it.each([
        ['título', { title: 'Otro' }],
        ['texto', { content: 'Texto cambiado.' }],
        ['categoría', { category: 'Temático' }],
        ['autor', { authorName: 'Ricardo' }],
        ['estado', { status: 'published' as const }],
        ['pasajes', { bibleReferences: ['Juan 3:17'] }],
        ['etiquetas', { tags: ['fe', 'gracia'] }],
    ])('cualquier cambio de %s cuenta', (_n, cambio) => {
        expect(hasUnsavedChanges({ ...base, ...cambio }, base)).toBe(true);
    });

    it('limpia los enlaces bíblicos viejos del asistente', () => {
        expect(cleanEditorContent('Ver \\[📖 Juan 3:16\\]\\(#bible-Juan%203%3A16\\) hoy')).toBe('Ver Juan 3:16 hoy');
    });
});
