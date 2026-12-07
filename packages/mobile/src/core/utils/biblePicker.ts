/**
 * Datos del selector de pasaje (libro → capítulo → versículo). Puro, para
 * probarlo sin pantalla.
 */

export interface PickerBook {
    id: string;
    name: string;
    chapters: number;
}

/**
 * Los libros partidos en Antiguo y Nuevo Testamento, en el orden en que
 * llegan (el canónico).
 *
 * Sesenta y seis botones en una sola nube obligaban a leerlos todos para
 * encontrar Romanos; partidos por testamento, el ojo va directo a la mitad
 * que corresponde. Un libro sin testamento conocido no se esconde: va con
 * el Antiguo, que es donde empieza la lista.
 */
export function booksByTestament<T extends { id: string }>(
    books: readonly T[],
    testamentOf: (bookId: string) => 'Old' | 'New' | null,
): { old: T[]; new: T[] } {
    const groups = { old: [] as T[], new: [] as T[] };
    for (const book of books) {
        if (testamentOf(book.id) === 'New') groups.new.push(book);
        else groups.old.push(book);
    }
    return groups;
}

/** `1..n`. Un capítulo sin versículos da una lista vacía, no `[1]`. */
export function numbersUpTo(n: number): number[] {
    // `Array.from` ya trata un largo negativo como cero.
    return Array.from({ length: Math.floor(n) }, (_, i) => i + 1);
}

/**
 * Cuántas celdas caben por fila y de qué ancho, para que la grilla llene el
 * ancho sin dejar una franja muerta a la derecha (el iPad rota: el ancho no
 * es fijo).
 */
export function gridLayout(width: number, minCell: number, gap: number): { columns: number; cell: number } {
    if (width <= 0 || minCell <= 0) return { columns: 1, cell: Math.max(0, width) };
    const columns = Math.max(1, Math.floor((width + gap) / (minCell + gap)));
    const cell = Math.floor((width - gap * (columns - 1)) / columns);
    return { columns, cell };
}
