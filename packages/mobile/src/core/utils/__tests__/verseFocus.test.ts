import { describe, expect, it } from '@jest/globals';

import { focusInChapter, focusScrollOffset } from '../verseFocus';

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
