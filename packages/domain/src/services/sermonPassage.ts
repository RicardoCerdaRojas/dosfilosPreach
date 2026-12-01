import { findBooksByAlias, getBookById, normalizeAlias, type BibleCanonBook } from '../bible/canon/BibleCanon';
import { formatPassageReference, parsePassageReference, type PassageReference } from '../bible/canon/passage-reference';

/**
 * El pasaje de un sermón como DATO, no como texto libre (fase 6.1 del módulo
 * de sermones). Medido en producción (2026-11-30): 93 % de las 221
 * referencias ya tenían la forma «Libro cap:vers»; el resto eran cosas como
 * «Daniel», «filemon», «hebreos 12 : 1-3» o varias juntas en un solo texto.
 *
 * Se apoya en el analizador del canon que ya usa la exégesis
 * (`parsePassageReference` / `formatPassageReference`): una sola regla y una
 * sola forma escrita en toda la app. Aquí solo se suma lo que los sermones
 * tienen y el canon no acepta: el libro solo («Daniel») y la escritura suelta
 * («hebreos 12 : 1-3», «Flp»).
 */
export interface SermonPassage {
    book: BibleCanonBook;
    /** Null = el libro entero («Daniel»). */
    ref: PassageReference | null;
}

/** Abreviaturas que usan los pastores y el canon no tiene. */
const ALIAS_EXTRA: Record<string, string> = { flp: 'Fil' };

function limpia(raw: string): string {
    let s = raw.replace(/ /g, ' ').trim();
    // «12 : 1 - 3» → «12:1-3».
    s = s.replace(/(\d)\s*([:.])\s*(?=\d)/g, '$1$2').replace(/(\d)\s*([-–—])\s*(?=\d)/g, '$1$2');
    const m = s.match(/^((?:[1-3]\s?)?[\p{L}.]+)(.*)$/u);
    if (m) {
        const extra = ALIAS_EXTRA[normalizeAlias(m[1]!)];
        if (extra) s = extra + m[2];
    }
    return s;
}

/** Un pasaje escrito a mano → dato. Null si no es un pasaje. */
export function parseSermonPassage(raw: string): SermonPassage | null {
    const texto = limpia(raw);
    if (!texto) return null;
    const r = parsePassageReference(texto);
    if (r.ok) return { book: r.book, ref: r.ref };
    // El libro solo: «Daniel», «filemon».
    if (!r.ok && (r as { error?: string }).error === 'missing-chapter') {
        const libros = findBooksByAlias(texto);
        if (libros.length === 1) return { book: libros[0]!, ref: null };
    }
    return null;
}

/** Dato → la forma única de la app: «Hebreos 12:1-3», «Juan 3:16-4:2», «Daniel». */
export function formatSermonPassage(p: SermonPassage): string {
    return p.ref ? formatPassageReference(p.ref, 'es') : p.book.nameEs;
}

/** Desde lo que produce el selector de pasajes de la app. */
export function sermonPassageFromReference(ref: PassageReference): string | null {
    const book = getBookById(ref.bookId);
    return book ? formatSermonPassage({ book, ref }) : null;
}

const separa = (r: string) => r.split(/;\s*|,\s+(?=\D)/).map((x) => x.trim()).filter(Boolean);

/**
 * Un texto con uno o varios pasajes («Rut 1:1; Rut 2:1, Rut 3:1») → la lista
 * normalizada y sin repetidos. Lo que no se reconoce se deja como está (nunca
 * se pierde lo que escribió el pastor): `unrecognized` lo dice.
 */
export function normalizeSermonPassages(refs: readonly string[]): { references: string[]; unrecognized: string[] } {
    const references: string[] = [];
    const unrecognized: string[] = [];
    for (const r of refs) {
        for (const parte of separa(r)) {
            const p = parseSermonPassage(parte);
            const s = p ? formatSermonPassage(p) : parte;
            if (!p) unrecognized.push(parte);
            if (!references.includes(s)) references.push(s);
        }
    }
    return { references, unrecognized };
}

/** Para ordenar en orden canónico: libro, capítulo, versículo. Sin pasaje, al final. */
export function canonicalPassageKey(refs: readonly string[] | undefined): number {
    for (const r of refs ?? []) {
        for (const parte of separa(r)) {
            const p = parseSermonPassage(parte);
            if (p) return p.book.canonicalOrder * 1_000_000 + (p.ref?.chapterStart ?? 0) * 1_000 + (p.ref?.verseStart ?? 0);
        }
    }
    return Number.MAX_SAFE_INTEGER;
}

/** Los libros de los pasajes de un sermón (para filtrar por libro). */
export function sermonPassageBooks(refs: readonly string[] | undefined): BibleCanonBook[] {
    const out: BibleCanonBook[] = [];
    for (const r of refs ?? []) {
        for (const parte of separa(r)) {
            const p = parseSermonPassage(parte);
            if (p && !out.some((b) => b.id === p.book.id)) out.push(p.book);
        }
    }
    return out;
}

/**
 * D3 (fase 6.5): la categoría de valores fijos se quita y su valor pasa a
 * etiqueta. Los valores eran claves («adoracion»); la etiqueta es el nombre
 * («Adoración»). «otro» no dice nada: no se vuelve etiqueta. Un valor que
 * no es de la lista queda tal cual.
 */
const CATEGORIAS: Record<string, string | null> = {
    evangelismo: 'Evangelismo', discipulado: 'Discipulado', adoracion: 'Adoración', familia: 'Familia',
    juventud: 'Juventud', matrimonio: 'Matrimonio', finanzas: 'Finanzas', oracion: 'Oración', otro: null,
};
export function legacyCategoryTag(category: string | null | undefined): string | null {
    const c = (category ?? '').trim();
    if (!c) return null;
    const clave = c.toLowerCase();
    return clave in CATEGORIAS ? CATEGORIAS[clave]! : c;
}
