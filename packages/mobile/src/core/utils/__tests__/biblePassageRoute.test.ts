import { describe, expect, it } from '@jest/globals';

import { parsePassageParams, passageParams } from '../biblePassageRoute';

describe('passageParams — el pasaje como parámetros de la ruta', () => {
    it('capítulo, versículo y rango, con la marca del pedido', () => {
        expect(passageParams({ book: 'JOH', chapter: 3, verse: 16, endVerse: 18 }, 42)).toEqual({
            book: 'JOH',
            chapter: '3',
            verse: '16',
            endVerse: '18',
            at: '42',
        });
        expect(passageParams({ book: 'ROM', chapter: 8 }, 7)).toEqual({ book: 'ROM', chapter: '8', at: '7' });
    });

    it('un fin de rango sin comienzo no viaja', () => {
        expect(passageParams({ book: 'ROM', chapter: 8, endVerse: 4 }, 1)).toEqual({ book: 'ROM', chapter: '8', at: '1' });
    });

    it('ida y vuelta', () => {
        const request = { book: 'PSA', chapter: 119, verse: 105, endVerse: 112 };
        expect(parsePassageParams(passageParams(request, 9))).toEqual({ ...request, at: '9' });
    });
});

describe('parsePassageParams — una ruta se puede escribir a mano: todo se valida', () => {
    it('acepta minúsculas en el libro y arreglos de expo-router', () => {
        expect(parsePassageParams({ book: ['jon'], chapter: ['2'], at: ['5'] })).toEqual({
            book: 'JON',
            chapter: 2,
            verse: undefined,
            endVerse: undefined,
            at: '5',
        });
    });

    it('sin libro conocido o sin capítulo, no hay pedido', () => {
        expect(parsePassageParams({})).toBeNull();
        expect(parsePassageParams({ book: 'XXX', chapter: '1' })).toBeNull();
        expect(parsePassageParams({ book: 'JOH' })).toBeNull();
        expect(parsePassageParams({ book: 'JOH', chapter: '0' })).toBeNull();
        expect(parsePassageParams({ book: 'JOH', chapter: '3abc' })).toBeNull();
        expect(parsePassageParams({ book: 'JOH', chapter: '-3' })).toBeNull();
        // Números que `Number` acepta pero no son un capítulo escrito.
        expect(parsePassageParams({ book: 'JOH', chapter: '2.5' })).toBeNull();
        expect(parsePassageParams({ book: 'JOH', chapter: '1e1' })).toBeNull();
    });

    it('con un parámetro repetido manda el primero', () => {
        expect(parsePassageParams({ book: ['JOH', 'ROM'], chapter: ['3', '4'], verse: ['16', '17'] })).toMatchObject({
            book: 'JOH',
            chapter: 3,
            verse: 16,
        });
    });

    it('un versículo inválido no tumba el pedido: se abre el capítulo', () => {
        expect(parsePassageParams({ book: 'JOH', chapter: '3', verse: 'x' })).toMatchObject({ chapter: 3, verse: undefined });
        expect(parsePassageParams({ book: 'JOH', chapter: '3', verse: '0' })).toMatchObject({ verse: undefined });
    });

    it('un fin de rango sin comienzo, o antes del comienzo, se ignora', () => {
        expect(parsePassageParams({ book: 'JOH', chapter: '3', endVerse: '18' })).toMatchObject({ verse: undefined, endVerse: undefined });
        expect(parsePassageParams({ book: 'JOH', chapter: '3', verse: '18', endVerse: '16' })).toMatchObject({ verse: 18, endVerse: undefined });
        expect(parsePassageParams({ book: 'JOH', chapter: '3', verse: '18', endVerse: '18' })).toMatchObject({ verse: 18, endVerse: undefined });
        expect(parsePassageParams({ book: 'JOH', chapter: '3', verse: '16', endVerse: '18' })).toMatchObject({ verse: 16, endVerse: 18 });
    });

    it('sin marca de pedido queda vacía, no indefinida', () => {
        expect(parsePassageParams({ book: 'JOH', chapter: '3' })?.at).toBe('');
    });
});
