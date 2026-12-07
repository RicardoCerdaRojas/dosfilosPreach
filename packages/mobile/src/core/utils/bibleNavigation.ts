/**
 * Moverse por la Biblia: el historial «atrás» y el paso de capítulo.
 *
 * Funciones puras: el lector guarda el estado y estas deciden qué sigue.
 */

/** Un lugar visitado, por id canónico: sobrevive a cambiar de versión. */
export interface VisitedPassage {
    book: string;
    chapter: number;
    /** El versículo que se estaba leyendo al salir; sin él, «atrás» vuelve al principio. */
    verse?: number;
}

/** Tope del historial. Diez saltos alcanzan para volver; más es una lista que nadie recorre. */
export const HISTORY_MAX = 10;

const samePlace = (a: VisitedPassage, b: VisitedPassage) => a.book === b.book && a.chapter === b.chapter;

/**
 * Anota de dónde se salió al SALTAR a otro lugar.
 *
 * Sólo los saltos (una cita, el selector, una marca, Inicio) entran: pasar de
 * capítulo con las flechas es leer de corrido, y llenar el historial con
 * cada capítulo haría que «atrás» fuera otra forma de pasar páginas.
 *
 * Saltar dentro del mismo capítulo no anota nada (volver sería quedarse), y
 * el mismo capítulo dos veces seguidas se anota una sola vez, con el
 * versículo de la última salida.
 */
export function recordJump(
    stack: readonly VisitedPassage[],
    from: VisitedPassage,
    to: VisitedPassage,
    max: number = HISTORY_MAX,
): VisitedPassage[] {
    if (samePlace(from, to)) return [...stack];
    const top = stack[stack.length - 1];
    const next = top && samePlace(top, from) ? [...stack.slice(0, -1), from] : [...stack, from];
    return next.slice(Math.max(0, next.length - max));
}

/** A dónde lleva «atrás» desde `here`: el último lugar anotado que no sea éste. */
export function peekJump(stack: readonly VisitedPassage[], here: VisitedPassage): VisitedPassage | null {
    for (let i = stack.length - 1; i >= 0; i--) {
        if (!samePlace(stack[i]!, here)) return stack[i]!;
    }
    return null;
}

/**
 * Saca el lugar al que vuelve «atrás». Los anotados que coinciden con donde
 * ya se está (se volvió con las flechas) se descartan: volver ahí sería
 * quedarse, y el botón prometería un viaje que no hace.
 */
export function popJump(
    stack: readonly VisitedPassage[],
    here: VisitedPassage,
): { entry: VisitedPassage | null; rest: VisitedPassage[] } {
    for (let i = stack.length - 1; i >= 0; i--) {
        if (!samePlace(stack[i]!, here)) return { entry: stack[i]!, rest: stack.slice(0, i) };
    }
    return { entry: null, rest: [] };
}

/**
 * El capítulo anterior o siguiente, CRUZANDO libros: después de Juan 21
 * viene Hechos 1. Antes la flecha se apagaba al final del libro y había que
 * ir al selector para seguir leyendo.
 *
 * `books` va en el orden canónico, que es como lo entrega el repositorio.
 */
export function adjacentChapter(
    books: readonly { id: string; chapters: number }[],
    bookId: string,
    chapter: number,
    delta: 1 | -1,
): { bookId: string; chapter: number } | null {
    const index = books.findIndex((b) => b.id === bookId);
    if (index === -1) return null;
    const book = books[index]!;
    const next = chapter + delta;
    if (next >= 1 && next <= book.chapters) return { bookId, chapter: next };
    const neighbor = books[index + delta];
    if (!neighbor || neighbor.chapters < 1) return null;
    return { bookId: neighbor.id, chapter: delta === 1 ? 1 : neighbor.chapters };
}
