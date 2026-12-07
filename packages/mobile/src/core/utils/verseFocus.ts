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
