/**
 * Fase 5d de confesiones (D17): el léxico del estudio pastoral de palabra se
 * busca por el lema DEL TEXTO, no por el que escribe el asistente. Se ubica la
 * palabra en su versículo con los datos del analizador (MorphGNT para el
 * griego, OSHB para el hebreo) y de ahí sale la clave del léxico.
 *
 * Funciones puras. Las de léxico son COPIA de `@dosfilos/domain`
 * (`language-structure/lexiconArticle.ts`), porque `functions` no importa el
 * dominio; la prueba de paridad (`__tests__/lexicoDelTexto.test.ts`) las
 * compara con las originales.
 */

export type LexiconRun = string | readonly [string, string] | readonly [string, string, string];
export interface LexiconPart { readonly n?: string; readonly nivel: number; readonly t: readonly LexiconRun[] }
export interface LexiconArticle { readonly id: string; readonly lema: string; readonly estado: 'completa' | 'esquema'; readonly partes: readonly LexiconPart[] }
export interface LexiconShard { readonly claves: Readonly<Record<string, string>>; readonly entradas: Readonly<Record<string, LexiconArticle>> }

/** Una palabra de un capítulo de `language-data/v1/{gr,he}/LIBRO/CAP.json`. */
export interface PalabraDelCapitulo { readonly r: string; readonly t: string; readonly l: string }

const sinMarcas = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Copia de `greekLexiconShard`. */
export function greekLexiconShard(lemma: string): string {
    return [...sinMarcas(lemma.normalize('NFC'))].slice(0, 2).map((c) => c.codePointAt(0)!.toString(16)).join('-');
}

/** Copia de `hebrewLexiconShard`. */
export function hebrewLexiconShard(strong: string): string {
    return /^\d/.test(strong) ? String(Math.floor(parseInt(strong, 10) / 500)).padStart(2, '0') : 'particulas';
}

const PARTICULAS = new Set(['b', 'c', 'd', 'i', 'k', 'l', 'm', 's']);

/** Copia de `oshbStrongKeys`. */
export function oshbStrongKeys(oshbLemmas: string | readonly string[] | undefined): string[] {
    if (!oshbLemmas) return [];
    const lista = typeof oshbLemmas === 'string' ? [oshbLemmas] : oshbLemmas;
    return [...new Set(lista.flatMap((l) => {
        const partes = l.split('/').map((p) => p.replace(/[\s+]/g, ''));
        const numeros = partes.filter((p) => /^\d+[a-z]?$/.test(p));
        if (numeros.length) return numeros;
        const ultima = partes[partes.length - 1] ?? '';
        return PARTICULAS.has(ultima) ? [ultima] : [];
    }))];
}

/** Copia de `lexiconPartText`. */
export function lexiconPartText(p: LexiconPart): string {
    return p.t.map((r) => (typeof r === 'string' ? r : r[1])).join('');
}

/** Las carpetas hebreas de los datos usan los nombres de OSHB; las griegas, el código del canon. */
export const CARPETA_HEBREA: Readonly<Record<string, string>> = {
    GEN: 'Gen', EXO: 'Exod', LEV: 'Lev', NUM: 'Num', DEU: 'Deut', JOS: 'Josh', JDG: 'Judg', RUT: 'Ruth',
    '1SA': '1Sam', '2SA': '2Sam', '1KI': '1Kgs', '2KI': '2Kgs', '1CH': '1Chr', '2CH': '2Chr', EZR: 'Ezra',
    NEH: 'Neh', EST: 'Esth', JOB: 'Job', PSA: 'Ps', PRO: 'Prov', ECC: 'Eccl', SNG: 'Song', ISA: 'Isa',
    JER: 'Jer', LAM: 'Lam', EZK: 'Ezek', DAN: 'Dan', HOS: 'Hos', JOL: 'Joel', AMO: 'Amos', OBA: 'Obad',
    JON: 'Jonah', MIC: 'Mic', NAM: 'Nah', HAB: 'Hab', ZEP: 'Zeph', HAG: 'Hag', ZEC: 'Zech', MAL: 'Mal',
};

/** La carpeta de un libro (código del canon) en los datos del idioma, o null si el libro no es de ese testamento. */
export function carpetaDelLibro(libro: string, idioma: 'gr' | 'he'): string | null {
    if (idioma === 'he') return CARPETA_HEBREA[libro] ?? null;
    return CARPETA_HEBREA[libro] ? null : libro;
}

/**
 * La forma para comparar: sin acentos, vocales ni cantilación, sin
 * puntuación ni maqaf, en minúscula, con la sigma y las finales hebreas
 * normalizadas («ψευδοδιδάσκαλοι,» = «ψευδοδιδασκαλοι»; «עַמֵּךְ» = «עמכ»).
 */
export function formaBase(s: string): string {
    return sinMarcas(s)
        .replace(/[^\p{L}]/gu, '')
        .replace(/ς/g, 'σ')
        .replace(/[ךםןףץ]/g, (c) => ({ ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' })[c]!);
}

const versoDe = (p: PalabraDelCapitulo) => Number(p.r.split('!')[0]);

/** La clave del léxico de una palabra del capítulo: el lema de MorphGNT (NFC) o los Strong de OSHB. */
export function clavesDeLaPalabra(p: PalabraDelCapitulo, idioma: 'gr' | 'he'): string[] {
    return idioma === 'gr' ? [p.l.split('|')[0]!.normalize('NFC')] : oshbStrongKeys(p.l);
}

export interface Ubicacion {
    /** Cómo se halló: por la forma en el versículo, por el lema en el versículo o por la forma en el capítulo. */
    readonly por: 'forma' | 'lema' | 'capitulo';
    readonly palabras: readonly PalabraDelCapitulo[];
}

/**
 * Ubica la palabra que eligió el asistente entre las del capítulo:
 *   1. por la forma, en los versículos citados (cada palabra si son varias:
 *      «Ἰησοῦν Χριστὸν»);
 *   2. por el lema, en esos versículos (el asistente escribió λυθήσονται y el
 *      texto dice λυθήσεται: el lema λύω coincide). `lemaDe` da el lema de
 *      una palabra del capítulo (en hebreo sale del BDB, por eso se pasa);
 *   3. por la forma, en todo el capítulo (versículo mal citado, salmos con
 *      otra numeración).
 * Si nada coincide, null: sin léxico, nunca a ciegas.
 */
export async function ubicarPalabra(args: {
    palabras: readonly PalabraDelCapitulo[];
    versiculos: readonly number[];
    palabra: string;
    lemaDelAsistente: string;
    lemaDe: (p: PalabraDelCapitulo) => Promise<string | null>;
}): Promise<Ubicacion | null> {
    const piezas = args.palabra.split(/\s+/).map(formaBase).filter(Boolean);
    const enVersos = args.palabras.filter((p) => args.versiculos.includes(versoDe(p)));
    const porForma = (lista: readonly PalabraDelCapitulo[]) => {
        const halladas: PalabraDelCapitulo[] = [];
        for (const pieza of piezas) {
            const p = lista.find((x) => formaBase(x.t) === pieza);
            if (p && !halladas.includes(p)) halladas.push(p);
        }
        return halladas;
    };

    const directas = porForma(enVersos);
    if (directas.length) return { por: 'forma', palabras: directas };

    const lema = formaBase(args.lemaDelAsistente);
    if (lema) {
        for (const p of enVersos) {
            const suyo = await args.lemaDe(p);
            if (suyo && formaBase(suyo) === lema) return { por: 'lema', palabras: [p] };
        }
    }

    const enCapitulo = porForma(args.palabras);
    return enCapitulo.length ? { por: 'capitulo', palabras: enCapitulo } : null;
}

/** Cuánto de la entrada lee el asistente (D18): encabezado y primeros sentidos. */
export const LARGO_PARA_EL_ASISTENTE = 3000;

/**
 * Una entrada como texto plano para el prompt: un renglón por parte, con su
 * número y sangría por nivel. Corta en el límite de una parte (al menos la
 * primera) y avisa del corte.
 */
export function textoDeEntrada(e: LexiconArticle, largo = LARGO_PARA_EL_ASISTENTE): string {
    const renglones: string[] = [];
    let usado = 0;
    for (const p of e.partes) {
        const renglon = `${'  '.repeat(Math.max(0, p.nivel - 1))}${p.n ? `${p.n} ` : ''}${lexiconPartText(p)}`.trimEnd();
        if (renglones.length && usado + renglon.length > largo) {
            renglones.push('[…entrada recortada]');
            break;
        }
        renglones.push(renglon);
        usado += renglon.length + 1;
    }
    return renglones.join('\n');
}
