import { parseBibleReferenceParts } from '@dosfilos/domain';

import { getCanonicalId } from '@/domain/bible/utils/BibleMetadata';

/**
 * Un pasaje pedido, en el ÚNICO vocabulario que comparten todas las versiones:
 * el libro por su id canónico (`JON`, `JOH`).
 *
 * Los ids del dato no cruzan entre versiones —en la RVR Jonás es `jn` y en la
 * ASV `32`, y `Jn` es un alias de Juan—, así que un pedido que viaja de una
 * pantalla a otra (Inicio, una marca, el sermón) no puede llevar el id de una
 * versión: lo traduce quien abre, contra la versión que tiene abierta.
 */
export interface PassageRequest {
    /** Id canónico de tres letras (`JOH`). */
    book: string;
    chapter: number;
    verse?: number;
    endVerse?: number;
}

/** El mismo pasaje ya traducido a una versión concreta y validado contra su texto. */
export interface PassageTarget {
    bookId: string;
    chapter: number;
    verse?: number;
    endVerse?: number;
}

/** Lo que el lector sabe de la versión abierta. Una interfaz para probarlo sin el JSON. */
export interface PassageLookup {
    bookIdFor(canonical: string): string | null;
    chapterCount(bookId: string): number;
    verseCount(bookId: string, chapter: number): number;
}

export interface ReferenceQuery {
    request: PassageRequest;
    /**
     * Sólo el libro, sin números («Romanos», «Mal»). Puede ser una palabra
     * que se quería BUSCAR —«mal» es Malaquías y también «maldad»—, así que
     * la búsqueda por palabra no se apaga: el salto se ofrece al lado.
     */
    bookOnly: boolean;
}

/** Separadores que quedan colgando mientras se escribe: «Juan 3:», «Ro 8:28.». */
const TRAILING = /[\s:.,;–-]+$/;

/**
 * Lo que el pastor escribió en el buscador, leído como cita.
 *
 * NO HAY PARSER NUEVO: es el del dominio, el mismo de la web. Lo único que se
 * hace aquí es tolerar lo que queda a medio escribir (un «:» al final) y pasar
 * el libro al id canónico. Los ids del dominio son los de la RVR, por eso la
 * traducción se hace con la tabla de la RVR.
 */
export function readReferenceQuery(text: string): ReferenceQuery | null {
    const cleaned = text.trim().replace(TRAILING, '');
    const parts = parseBibleReferenceParts(cleaned);
    if (!parts) return null;
    // Un id del dominio que la tabla de la RVR no conozca da un canónico
    // inexistente, y el lector no lo encuentra: no se ofrece un salto roto.
    const book = getCanonicalId(parts.bookId, 'RVR1960');
    const verse = parts.verseStart > 0 ? parts.verseStart : undefined;
    const endVerse = verse !== undefined && (parts.verseEnd ?? 0) > verse ? parts.verseEnd : undefined;
    // El ordinal del libro («1 Co») no cuenta como número del pasaje.
    const bookOnly = !/\d/.test(cleaned.replace(/^[1-3]\s?/, ''));
    return { request: { book, chapter: parts.chapter, verse, endVerse }, bookOnly };
}

/** Una cita escrita (la del sermón, la del plan) como pedido, o `null` si no se entiende. */
export function passageFromReference(reference: string): PassageRequest | null {
    return readReferenceQuery(reference)?.request ?? null;
}

/** Una marca guardada: su versión dice cómo leer su id de libro. */
export function passageFromMark(mark: { versionId: string; bookId: string; chapter: number; verse: number }): PassageRequest {
    return {
        book: getCanonicalId(mark.bookId, mark.versionId.toUpperCase()),
        chapter: mark.chapter,
        verse: mark.verse,
    };
}

/**
 * El pedido contra el texto real de la versión abierta.
 *
 * Un capítulo que no existe no se abre (`null`): abrir otro sería mentir.
 * Un versículo de más sí degrada al capítulo —«Juan 3:99» lleva a Juan 3—, y
 * un rango que se pasa del final se corta en el último versículo.
 */
export function resolvePassage(request: PassageRequest, lookup: PassageLookup): PassageTarget | null {
    const bookId = lookup.bookIdFor(request.book);
    if (!bookId) return null;
    if (!Number.isInteger(request.chapter) || request.chapter < 1) return null;
    if (request.chapter > lookup.chapterCount(bookId)) return null;
    const target: PassageTarget = { bookId, chapter: request.chapter };
    const verses = lookup.verseCount(bookId, request.chapter);
    const verse = request.verse;
    if (verse === undefined || !Number.isInteger(verse) || verse < 1 || verse > verses) return target;
    target.verse = verse;
    const end = request.endVerse === undefined ? undefined : Math.min(request.endVerse, verses);
    if (end !== undefined && end > verse) target.endVerse = end;
    return target;
}

/**
 * El texto del pasaje para anticiparlo antes de ir: sus versículos, o el
 * primero del capítulo si se pidió el capítulo entero.
 */
export function passagePreview(verses: readonly string[] | null, target: { verse?: number; endVerse?: number }): string {
    if (!verses?.length) return '';
    const from = target.verse ?? 1;
    const to = target.verse === undefined ? 1 : (target.endVerse ?? target.verse);
    return verses.slice(from - 1, to).join(' ').trim();
}

/**
 * Cómo se nombra un pasaje, como clave i18n y sus valores: el formato de la
 * cita es del catálogo, no del código.
 */
export function passageLabel(
    bookName: string,
    passage: { chapter: number; verse?: number; endVerse?: number },
): { key: 'bible:passage_chapter' | 'bible:passage_verse' | 'bible:passage_range'; values: Record<string, string | number> } {
    const { chapter, verse, endVerse } = passage;
    if (verse === undefined) return { key: 'bible:passage_chapter', values: { book: bookName, chapter } };
    if (endVerse === undefined || endVerse <= verse) {
        return { key: 'bible:passage_verse', values: { book: bookName, chapter, verse } };
    }
    return { key: 'bible:passage_range', values: { book: bookName, chapter, verse, end: endVerse } };
}
