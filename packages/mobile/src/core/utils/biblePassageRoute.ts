import { BOOK_METADATA } from '@/domain/bible/utils/BibleMetadata';

import type { PassageRequest } from './biblePassage';

/**
 * Abrir la Biblia en un pasaje desde otra pantalla: los parámetros de la ruta.
 *
 * `at` es la marca de tiempo del pedido. Sin ella, tocar dos veces el mismo
 * pasaje desde Inicio —con una lectura en el medio— no hacía nada la
 * segunda: los parámetros eran idénticos y el lector no tenía cómo saber
 * que era un pedido nuevo.
 */
export interface PassageParams {
    [key: string]: string;
    book: string;
    chapter: string;
    at: string;
}

export interface PassageRouteRequest extends PassageRequest {
    at: string;
}

export function passageParams(request: PassageRequest, now: number = Date.now()): PassageParams {
    const params: PassageParams = { book: request.book, chapter: String(request.chapter), at: String(now) };
    if (request.verse !== undefined) params.verse = String(request.verse);
    if (request.verse !== undefined && request.endVerse !== undefined) params.endVerse = String(request.endVerse);
    return params;
}

type RawParams = Record<string, string | string[] | undefined>;

/** Un entero positivo escrito en la ruta, o `undefined`. «3abc» y «0» no lo son. */
function positive(value: string | string[] | undefined): number | undefined {
    const raw = Array.isArray(value) ? value[0] : value;
    if (raw === undefined || !/^\d+$/.test(raw)) return undefined;
    const n = Number(raw);
    return n >= 1 ? n : undefined;
}

/**
 * Los parámetros de la ruta como pedido, o `null` si no forman uno.
 *
 * Una ruta se puede escribir a mano (un enlace, una notificación): todo se
 * valida. Un versículo inválido no tumba el pedido —se abre el capítulo—, y
 * un fin de rango sin comienzo o antes del comienzo se ignora.
 */
export function parsePassageParams(raw: RawParams): PassageRouteRequest | null {
    const bookRaw = Array.isArray(raw.book) ? raw.book[0] : raw.book;
    const atRaw = Array.isArray(raw.at) ? raw.at[0] : raw.at;
    const book = bookRaw?.toUpperCase();
    if (!book || !BOOK_METADATA[book]) return null;
    const chapter = positive(raw.chapter);
    if (chapter === undefined) return null;
    const verse = positive(raw.verse);
    const end = positive(raw.endVerse);
    return {
        book,
        chapter,
        verse,
        endVerse: end !== undefined && verse !== undefined && end > verse ? end : undefined,
        at: atRaw ?? '',
    };
}
