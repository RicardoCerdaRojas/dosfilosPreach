import { splitWords } from '@dosfilos/domain';

/**
 * La selección por palabra del lector, sin pantalla: qué cae dentro, cómo se
 * ordenan los extremos y qué texto abarca. Vivía dentro del componente; afuera
 * se prueba sin montar nada.
 */

/** Una palabra del capítulo, con su dirección: versículo y posición. */
export interface PlacedWord {
    text: string;
    verse: number;
    /** Posición dentro del versículo. Es el ancla de una marca parcial. */
    index: number;
    /** La primera palabra del versículo lleva el número en volado. */
    leading: boolean;
}

/** Selección viva: de una palabra a otra, cruzando versículos si hace falta. */
export interface WordSelection {
    startVerse: number;
    startWord: number;
    endVerse: number;
    endWord: number;
}

/** ¿La palabra `(verse, index)` cae dentro del rango? */
export function inSelection(verse: number, index: number, s: WordSelection | null): boolean {
    if (!s) return false;
    const after = verse > s.startVerse || (verse === s.startVerse && index >= s.startWord);
    const before = verse < s.endVerse || (verse === s.endVerse && index <= s.endWord);
    return after && before;
}

/** Ordena los extremos: se puede arrastrar hacia atrás. */
export function normalizeSelection(a: PlacedWord, b: PlacedWord): WordSelection {
    const aFirst = a.verse < b.verse || (a.verse === b.verse && a.index <= b.index);
    const start = aFirst ? a : b;
    const end = aFirst ? b : a;
    return {
        startVerse: start.verse,
        startWord: start.index,
        endVerse: end.verse,
        endWord: end.index,
    };
}

/** El texto exacto que abarca una selección, para copiarlo al sermón. */
export function selectionText(verses: string[], selection: WordSelection): string {
    const parts: string[] = [];
    for (let verse = selection.startVerse; verse <= selection.endVerse; verse += 1) {
        const words = splitWords(verses[verse - 1] ?? '').map((w) => w.text);
        const from = verse === selection.startVerse ? selection.startWord : 0;
        const to = verse === selection.endVerse ? selection.endWord : words.length - 1;
        parts.push(words.slice(from, to + 1).join(' '));
    }
    return parts.join(' ').trim();
}
