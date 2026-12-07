/**
 * El pasaje al que se llegó: cuáles versículos se destacan y a qué altura
 * se lleva el capítulo para mostrarlos.
 */

export interface VerseFocus {
    bookId: string;
    chapter: number;
    start: number;
    end: number;
}

/** El destacado vale sólo en SU capítulo: al pasar de página no se arrastra. */
export function focusInChapter(
    focus: VerseFocus | null,
    bookId: string,
    chapter: number,
): { start: number; end: number } | null {
    if (!focus || focus.bookId !== bookId || focus.chapter !== chapter) return null;
    return { start: focus.start, end: focus.end };
}

/**
 * Cuánto desplazar el capítulo para que el versículo quede cerca de arriba,
 * con `margin` de aire: un renglón del anterior a la vista ayuda a entrar en
 * el texto en vez de caer en seco.
 *
 * Las dos alturas vienen en la misma escala (ventana + desplazamiento al
 * medir), así que su diferencia es la distancia dentro del capítulo.
 */
export function focusScrollOffset(verseTop: number, contentTop: number, margin: number): number {
    return Math.max(0, Math.round(verseTop - contentTop - margin));
}

/**
 * El versículo que se está leyendo: el último cuyo principio ya pasó el borde
 * de arriba (con el mismo aire con que se llega). Es lo que «atrás» devuelve
 * a la vista; `null` en el principio del capítulo, antes del primero.
 *
 * Misma escala que `focusScrollOffset`: `verseTop - contentTop` es la altura
 * del versículo dentro del capítulo, y se compara con el desplazamiento.
 */
export function verseAtOffset(
    byVerse: ReadonlyMap<number, number>,
    contentTop: number,
    scrollOffset: number,
    margin: number,
): number | null {
    let reading: number | null = null;
    let readingTop = -Infinity;
    for (const [verse, top] of byVerse) {
        const inChapter = top - contentTop;
        if (inChapter <= scrollOffset + margin && inChapter > readingTop) {
            reading = verse;
            readingTop = inChapter;
        }
    }
    return reading;
}
