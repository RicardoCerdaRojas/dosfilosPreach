/**
 * Moverse por la Biblia: el historial «atrás» y el paso de capítulo.
 *
 * Funciones puras: el lector guarda el estado y estas deciden qué sigue.
 */

/** Un lugar visitado, por id canónico: sobrevive a cambiar de versión. */
export interface VisitedPassage {
    book: string;
    chapter: number;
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
 * el mismo lugar dos veces seguidas se anota una sola vez.
 */
export function recordJump(
    stack: readonly VisitedPassage[],
    from: VisitedPassage,
    to: VisitedPassage,
    max: number = HISTORY_MAX,
): VisitedPassage[] {
    if (samePlace(from, to)) return [...stack];
    const top = stack[stack.length - 1];
    const next = top && samePlace(top, from) ? [...stack] : [...stack, from];
    return next.slice(Math.max(0, next.length - max));
}

/** Saca el último lugar. Con la pila vacía no hay a dónde volver. */
export function popJump(stack: readonly VisitedPassage[]): { entry: VisitedPassage | null; rest: VisitedPassage[] } {
    if (stack.length === 0) return { entry: null, rest: [] };
    return { entry: stack[stack.length - 1]!, rest: stack.slice(0, -1) };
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
