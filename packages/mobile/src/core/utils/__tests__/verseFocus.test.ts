import { describe, expect, it } from '@jest/globals';

import { focusInChapter, focusScrollOffset, verseAtOffset } from '../verseFocus';

describe('focusInChapter — el destacado vive en su capítulo', () => {
    const focus = { bookId: 'jo', chapter: 3, start: 16, end: 18 };

    it('en su capítulo, el rango', () => {
        expect(focusInChapter(focus, 'jo', 3)).toEqual({ start: 16, end: 18 });
    });

    it('en otro capítulo o libro, nada', () => {
        expect(focusInChapter(focus, 'jo', 4)).toBeNull();
        expect(focusInChapter(focus, 'jn', 3)).toBeNull();
        expect(focusInChapter(null, 'jo', 3)).toBeNull();
    });
});

describe('focusScrollOffset — el versículo cerca de arriba, con aire', () => {
    it('la distancia dentro del capítulo menos el aire', () => {
        expect(focusScrollOffset(1500, 300, 48)).toBe(1152);
    });

    it('nunca por encima del principio', () => {
        expect(focusScrollOffset(320, 300, 48)).toBe(0);
        expect(focusScrollOffset(348, 300, 48)).toBe(0);
    });

    it('redondea a puntos enteros', () => {
        expect(focusScrollOffset(1500.6, 300, 48)).toBe(1153);
    });
});

describe('verseAtOffset — el versículo que se está leyendo', () => {
    // Principio del contenido en 300; los versículos, a 100 puntos uno de otro.
    const byVerse = new Map([
        [1, 400],
        [2, 500],
        [3, 600],
        [4, 700],
    ]);

    it('el último que ya pasó el borde de arriba, con el aire', () => {
        expect(verseAtOffset(byVerse, 300, 250, 48)).toBe(2);
        // Justo en el borde cuenta como leído (300 = 252 + 48).
        expect(verseAtOffset(byVerse, 300, 252, 48)).toBe(3);
        expect(verseAtOffset(byVerse, 300, 251, 48)).toBe(2);
    });

    it('en el principio del capítulo, ninguno', () => {
        expect(verseAtOffset(byVerse, 300, 0, 48)).toBeNull();
        expect(verseAtOffset(new Map(), 300, 900, 48)).toBeNull();
    });

    it('al fondo, el último; el orden del mapa no importa', () => {
        const scrambled = new Map([
            [4, 700],
            [1, 400],
            [3, 600],
            [2, 500],
        ]);
        expect(verseAtOffset(scrambled, 300, 5000, 48)).toBe(4);
        expect(verseAtOffset(scrambled, 300, 150, 48)).toBe(1);
        expect(verseAtOffset(scrambled, 300, 330, 48)).toBe(3);
    });
});
