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

const LIBRO = /^((?:[1-3]\s?)?[\p{L}.]+)(.*)$/u;

function limpia(raw: string): string {
    let s = raw.replace(/ /g, ' ').trim();
    // «12 : 1 - 3» → «12:1-3».
    s = s.replace(/(\d)\s*([:.])\s*(?=\d)/g, '$1$2').replace(/(\d)\s*([-–—])\s*(?=\d)/g, '$1$2');
    const m = s.match(LIBRO);
    if (m) {
        const extra = ALIAS_EXTRA[normalizeAlias(m[1]!)];
        if (extra) s = extra + m[2];
    }
    return s;
}

/**
 * «Jud 3»: el canon desempata «Jud» (Jueces o Judas) por número de capítulos
 * y sale «Jueces 3», pero lo usual es el versículo 3 de Judas (un solo
 * capítulo). Cuando uno de los libros posibles tiene un capítulo y no hay
 * «:», no se adivina: queda como lo escribió el pastor.
 */
function libroAmbiguo(texto: string): boolean {
    const m = texto.match(LIBRO);
    if (!m || texto.includes(':')) return false;
    const libros = findBooksByAlias(m[1]!.replace(/\.$/, ''));
    return libros.length > 1 && libros.some((b) => b.chapterCount === 1);
}

/** Un pasaje escrito a mano → dato. Null si no es un pasaje. */
export function parseSermonPassage(raw: string): SermonPassage | null {
    const texto = limpia(raw);
    if (!texto || libroAmbiguo(texto)) return null;
    const r = parsePassageReference(texto);
    if (r.ok) return { book: r.book, ref: r.ref };
    // Libro de un capítulo: «Judas 3» es el versículo 3 (Judas 1:3).
    const err = (r as { error?: string }).error;
    if (err === 'chapter-out-of-range' && !texto.includes(':')) {
        const m = texto.match(LIBRO)!;
        const libros = findBooksByAlias(m[1]!.replace(/\.$/, ''));
        if (libros.length === 1 && libros[0]!.chapterCount === 1) {
            const v = parsePassageReference(`${m[1]} 1:${m[2]!.trim()}`);
            if (v.ok) return { book: v.book, ref: v.ref };
        }
    }
    // El libro solo: «Daniel», «filemon».
    if (err === 'missing-chapter') {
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
 * Las partes de un texto con varios pasajes. La que empieza con número
 * hereda el libro de la anterior: «Juan 3:16-18; 4:1» → Juan 4:1.
 */
function conLibro(partes: readonly string[]): { parte: string; p: SermonPassage | null }[] {
    let libro: BibleCanonBook | null = null;
    return partes.map((parte) => {
        let p = parseSermonPassage(parte);
        if (!p && libro && /^\d/.test(parte)) p = parseSermonPassage(`${libro.nameEs} ${parte}`);
        if (p) libro = p.book;
        return { parte, p };
    });
}

/**
 * Un texto con uno o varios pasajes («Rut 1:1; Rut 2:1, Rut 3:1») → la lista
 * normalizada y sin repetidos. Lo que no se reconoce se deja como está (nunca
 * se pierde lo que escribió el pastor): `unrecognized` lo dice.
 */
export function normalizeSermonPassages(refs: readonly string[]): { references: string[]; unrecognized: string[] } {
    const references: string[] = [];
    const unrecognized: string[] = [];
    const agrega = (s: string) => {
        if (!references.includes(s)) references.push(s);
    };
    for (const r of refs) {
        const partes = conLibro(separa(r));
        // Si una parte no se entiende, el texto queda entero como lo escribió
        // el pastor: partirlo dejaría una ficha suelta («4:1») sin libro.
        if (partes.some((x) => !x.p)) {
            unrecognized.push(r.trim());
            agrega(r.trim());
            continue;
        }
        for (const x of partes) agrega(formatSermonPassage(x.p!));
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

/**
 * Etiquetas que no se le muestran al pastor (relanzamiento, fase 5; D8: nunca
 * «IA»). El generador exprés —ya retirado— marcaba sus sermones con «AI
 * Generated»; esos sermones viejos la conservan en `tags`. No se borra del
 * dato: deja de mostrarse en tarjetas, tablas y filtros.
 */
const ETIQUETAS_OCULTAS = new Set(['ai generated', 'ai-generated', 'generado por ia', 'ia']);

export function etiquetasVisibles(tags: readonly string[] | null | undefined): string[] {
    return (tags ?? []).filter((t) => t.trim() && !ETIQUETAS_OCULTAS.has(t.trim().toLowerCase()));
}
