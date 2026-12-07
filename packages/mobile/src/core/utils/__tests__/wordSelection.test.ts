import { describe, expect, it } from '@jest/globals';

import { inSelection, normalizeSelection, selectionText } from '../wordSelection';

const word = (verse: number, index: number) => ({ text: '', verse, index, leading: index === 0 });

describe('selección por palabra', () => {
    const s = { startVerse: 2, startWord: 3, endVerse: 4, endWord: 1 };

    it('los extremos entran; lo de afuera no', () => {
        expect(inSelection(2, 3, s)).toBe(true);
        expect(inSelection(4, 1, s)).toBe(true);
        expect(inSelection(3, 99, s)).toBe(true);
        expect(inSelection(2, 2, s)).toBe(false);
        expect(inSelection(4, 2, s)).toBe(false);
        expect(inSelection(1, 5, s)).toBe(false);
        expect(inSelection(5, 0, s)).toBe(false);
        expect(inSelection(3, 0, null)).toBe(false);
    });

    it('arrastrar hacia atrás ordena los extremos', () => {
        expect(normalizeSelection(word(4, 1), word(2, 3))).toEqual(s);
        expect(normalizeSelection(word(2, 3), word(4, 1))).toEqual(s);
        expect(normalizeSelection(word(2, 5), word(2, 1))).toEqual({ startVerse: 2, startWord: 1, endVerse: 2, endWord: 5 });
    });

    it('el texto que abarca, cruzando versículos', () => {
        const verses = ['Uno dos tres', 'cuatro cinco seis', 'siete ocho'];
        expect(selectionText(verses, { startVerse: 1, startWord: 1, endVerse: 2, endWord: 1 })).toBe('dos tres cuatro cinco');
        expect(selectionText(verses, { startVerse: 3, startWord: 0, endVerse: 3, endWord: 0 })).toBe('siete');
    });
});
