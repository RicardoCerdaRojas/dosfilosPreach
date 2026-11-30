/**
 * Qué es cada cita (`>`) del texto de un sermón: UNA regla para el impreso
 * (Word y PDF, `sermonPrintBlocks`) y la pantalla (el detalle, fase 4.1 del
 * módulo de sermones). Antes la pantalla dibujaba todas las citas igual —una
 * barra gris— y el impreso distinguía tres cosas:
 *
 *  - `passage`: `> **Juan 14:13** — texto`, el pasaje de un punto con su
 *    referencia en negrita al comienzo;
 *  - `excerpt`: `> «…»` + `> — Autor, Título [S1]`, un extracto de un libro
 *    (citas ancladas): abre con comillas y el último párrafo es la atribución;
 *  - `highlight`: cualquier otra cita, la frase que el pastor quiere que se
 *    recuerde.
 */
export type SermonQuoteKind = 'passage' | 'excerpt' | 'highlight';

/**
 * Una referencia bíblica con la forma «Libro 1:2» (abreviada o no). En los
 * lugares donde se busca —la cabeza en negrita de una cita, el paréntesis que
 * cierra una referencia cruzada— la forma alcanza.
 */
export const SERMON_REFERENCE_SOURCE = String.raw`(?:[1-3]\s?)?[A-ZÁÉÍÓÚÑ][a-záéíóúñ]*\.?\s\d+:\d+(?:[-–]\d+(?::\d+)?)?(?:,\s?\d+(?:[-–]\d+)?)*`;
const SOLO_REFERENCIA = new RegExp(`^\\s*${SERMON_REFERENCE_SOURCE}\\s*$`);

export interface SermonQuoteShape {
    /** El texto del primer tramo del primer párrafo SI está en negrita; si no, null. */
    leadingBold: string | null;
    /** El texto de cada párrafo de la cita, en orden. */
    paragraphs: readonly string[];
}

export function classifySermonQuote(q: SermonQuoteShape): SermonQuoteKind {
    if (q.leadingBold !== null && SOLO_REFERENCIA.test(q.leadingBold)) return 'passage';
    const primero = q.paragraphs[0] ?? '';
    const ultimo = q.paragraphs[q.paragraphs.length - 1] ?? '';
    // Un diálogo con raya no abre con comillas.
    if (q.paragraphs.length > 1 && /^\s*[«"“]/.test(primero) && /^\s*—/.test(ultimo)) return 'excerpt';
    return 'highlight';
}

/** El id del sistema de citas al final de una atribución: `[S1]`. «[p. 45]» es del texto y queda. */
export const SERMON_EXCERPT_ID = /\s*\[[A-Za-z0-9_-]+\]\s*$/;

const PASAJE_CON_RAYA = new RegExp(`^(\\s*>\\s*\\*\\*${SERMON_REFERENCE_SOURCE}\\*\\*)\\s*[—–-]\\s*`, 'gm');
// Solo ids con letra (`[S1]`): un `[1]` es el marcador numérico de la cita,
// que en pantalla abre la fuente (revisión adversarial de la fase 4).
const ATRIBUCION_CON_ID = /^(\s*>\s*—[^\n]*?)\s*\[[A-Za-z_-][A-Za-z0-9_-]*\]\s*$/gm;

/**
 * El markdown de un sermón para la PANTALLA, con lo mismo que quita el
 * impreso: la raya entre la referencia de un pasaje y su texto (en pantalla la
 * referencia va en su propio renglón) y el id del sistema de citas al final de
 * la atribución de un extracto, que es para el sistema y no para el lector.
 * El marcador numérico (`[1]`, ya normalizado) queda: es el enlace a la fuente.
 */
export function sermonQuotesForScreen(markdown: string): string {
    return markdown.replace(PASAJE_CON_RAYA, '$1 ').replace(ATRIBUCION_CON_ID, '$1');
}
