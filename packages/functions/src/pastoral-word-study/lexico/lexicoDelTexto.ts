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

/** Una palabra de un capítulo de `language-data/v1/{gr,he}/LIBRO/CAP.json` (`pos` solo en griego). */
export interface PalabraDelCapitulo { readonly r: string; readonly t: string; readonly l: string; readonly pos?: string }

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

const FINALES: Readonly<Record<string, string>> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
const sinFinales = (s: string) => s.replace(/ς/g, 'σ').replace(/[ךםןףץ]/g, (c) => FINALES[c]!);

/**
 * La forma exacta: con acentos y vocales, sin cantilación (U+0591–05AF),
 * meteg, maqaf, paseq ni sof pasuq, sin puntuación, en minúscula, con la
 * sigma y las finales hebreas normalizadas. Distingue ἓν de ἐν y פֶּרֶץ de
 * פָּרַץ, que la forma base confunde.
 */
export function formaExacta(s: string): string {
    return sinFinales(
        s.normalize('NFD')
            .replace(/[֑-ֽ֯־׀׃]/g, '')
            .replace(/[^\p{L}\p{M}]/gu, '')
            .normalize('NFC')
            .toLowerCase(),
    );
}

/**
 * La forma base: además sin acentos, espíritus ni vocales. Atrapa lo que el
 * asistente escribe distinto (θεὸς/θεός, sin dagesh), pero confunde
 * palabras parecidas: por eso va después de la exacta y con desempate.
 */
export function formaBase(s: string): string {
    return sinFinales(sinMarcas(s).replace(/[^\p{L}]/gu, ''));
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

/** Las piezas de lo que eligió el asistente: «Ἰησοῦν Χριστὸν», «וַֽיְהִי־אוֹר». */
export const piezasDe = (palabra: string) => palabra.split(/[\s־]+/).filter((x) => formaBase(x));

/**
 * Ubica la palabra que eligió el asistente entre las del capítulo:
 *   1. por la forma, en los versículos citados: primero la exacta; si no, la
 *      base. Si quedan candidatas con lemas distintos, gana la que coincide
 *      con el lema del asistente (ἓν «uno» frente a ἐν «en»);
 *   2. por el lema, en esos versículos (el asistente escribió λυθήσονται y el
 *      texto dice λυθήσεται: el lema λύω coincide). `lemaDe` da el lema de
 *      una palabra del capítulo (en hebreo sale del BDB, por eso se pasa);
 *   3. por la forma, en todo el capítulo (versículo mal citado, salmos con
 *      otra numeración, o cita sin versículo: «Juan 3»).
 * Si nada coincide, null: sin léxico, nunca a ciegas.
 */
export async function ubicarPalabra(args: {
    palabras: readonly PalabraDelCapitulo[];
    versiculos: readonly number[];
    palabra: string;
    lemaDelAsistente: string;
    lemaDe: (p: PalabraDelCapitulo) => Promise<string | null>;
}): Promise<Ubicacion | null> {
    const piezas = piezasDe(args.palabra);
    const lema = formaBase(args.lemaDelAsistente);
    const coincideElLema = async (p: PalabraDelCapitulo) => {
        const suyo = await args.lemaDe(p);
        return !!suyo && !!lema && formaBase(suyo) === lema;
    };
    const elegir = async (candidatas: readonly PalabraDelCapitulo[]) => {
        if (new Set(candidatas.map((c) => c.l)).size > 1) {
            for (const c of candidatas) if (await coincideElLema(c)) return c;
        }
        return candidatas[0];
    };
    const porForma = async (lista: readonly PalabraDelCapitulo[]) => {
        const halladas: PalabraDelCapitulo[] = [];
        for (const pieza of piezas) {
            const exactas = lista.filter((x) => formaExacta(x.t) === formaExacta(pieza));
            const candidatas = exactas.length ? exactas : lista.filter((x) => formaBase(x.t) === formaBase(pieza));
            const p = candidatas.length ? await elegir(candidatas) : undefined;
            if (p && !halladas.includes(p)) halladas.push(p);
        }
        return halladas;
    };

    const enVersos = args.palabras.filter((p) => args.versiculos.includes(versoDe(p)));
    const directas = await porForma(enVersos);
    if (directas.length) return { por: 'forma', palabras: directas };

    if (lema) {
        for (const p of enVersos) {
            if (await coincideElLema(p)) return { por: 'lema', palabras: [p] };
        }
    }

    const enCapitulo = await porForma(args.palabras);
    return enCapitulo.length ? { por: 'capitulo', palabras: enCapitulo } : null;
}

/**
 * Si el asistente eligió varias palabras («ὁ λόγος», «ἐν Χριστῷ»), sin el
 * artículo, las conjunciones ni las preposiciones griegas (si queda alguna),
 * y primero la que coincide con su lema: esa da el lema y el enlace al LSJ.
 */
export function palabrasQueCuentan(palabras: readonly PalabraDelCapitulo[], lemaDelAsistente: string): PalabraDelCapitulo[] {
    if (palabras.length < 2) return [...palabras];
    const llenas = palabras.filter((p) => !/^(RA|C-|P-)/.test(p.pos ?? ''));
    const lista = llenas.length ? llenas : [...palabras];
    const lema = formaBase(lemaDelAsistente);
    return [...lista.filter((p) => formaBase(p.l) === lema), ...lista.filter((p) => formaBase(p.l) !== lema)];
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
