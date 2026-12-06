/**
 * Una entrada de léxico para la ficha de palabra (fase 5c, D12–D15):
 * Abbott-Smith para el griego del NT, el BDB para el hebreo. Los datos los
 * genera `scripts/language-structure/lexicons.mjs` y el sitio los sirve como
 * JSON estático, repartidos en archivos chicos.
 *
 * Sin HTML: una entrada es una lista de partes (un sentido, con su número y
 * su nivel) y cada parte una lista de tramos. La ficha los dibuja con React.
 */

/**
 * Un tramo de texto. Texto suelto, o con su tipo:
 *   - `d`: definición o glosa (en negrita);
 *   - `grc` / `he`: griego / hebreo (con su idioma, para la fuente y la lectura);
 *   - `i`: cursiva (títulos de obras, abreviaturas, lenguas cognadas);
 *   - `b`: rótulo (el binyan del BDB: «Qal», «Niph.»);
 *   - `ref`: una cita, con su referencia OSIS («John.13.35»).
 */
export type LexiconRun =
    | string
    | readonly ['d' | 'grc' | 'he' | 'i' | 'b', string]
    | readonly ['ref', string, string];

export interface LexiconPart {
    /** El número del sentido como lo imprime el léxico («1.», «(a)», «II»). */
    readonly n?: string;
    /** Cuántos sentidos la contienen: 0 es el encabezado de la entrada. */
    readonly nivel: number;
    readonly t: readonly LexiconRun[];
}

/**
 * `completa`: la entrada como la imprimió el léxico, con citas.
 * `esquema`: solo el esquema de sentidos del BDB, sin las citas (la edición
 * digital de Open Scriptures todavía no las transcribió).
 */
export type LexiconArticleState = 'completa' | 'esquema';

export interface LexiconArticle {
    readonly id: string;
    readonly lema: string;
    readonly estado: LexiconArticleState;
    readonly partes: readonly LexiconPart[];
}

/** Un archivo de léxico: clave (lema o Strong) → id, id → entrada. */
export interface LexiconShard {
    readonly claves: Readonly<Record<string, string>>;
    readonly entradas: Readonly<Record<string, LexiconArticle>>;
}

export interface ILexiconArticleProvider {
    /** La entrada de Abbott-Smith del lema de MorphGNT, o null si no la tiene. */
    greek(lemma: string): Promise<LexiconArticle | null>;
    /** La entrada del BDB de un Strong con su letra («1254a»; ver `oshbStrongKeys`), o null. */
    hebrew(strong: string): Promise<LexiconArticle | null>;
}

const sinMarcas = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * El archivo de un lema griego: sus dos primeras letras sin marcas, en código
 * («ἀγάπη» → «3b1-3b3»). Gemela de `fragmentoGriego` en el script; una prueba
 * exige que coincidan.
 */
export function greekLexiconShard(lemma: string): string {
    return [...sinMarcas(lemma.normalize('NFC'))].slice(0, 2).map((c) => c.codePointAt(0)!.toString(16)).join('-');
}

/**
 * El archivo de un Strong hebreo: de a 500 números («1254a» → «02»); las
 * partículas de una letra («l», «b»…) van en `particulas`. Gemela de `fragmentoHebreo`.
 */
export function hebrewLexiconShard(strong: string): string {
    return /^\d/.test(strong) ? String(Math.floor(parseInt(strong, 10) / 500)).padStart(2, '0') : 'particulas';
}

/** Las partículas que OSHB escribe con una letra y que tienen entrada en el BDB (לְ, בְּ, מִן, כְּ, וְ, הַ, הֲ, שֶׁ). */
const PARTICULAS = new Set(['b', 'c', 'd', 'i', 'k', 'l', 'm', 's']);

/**
 * Las claves del BDB de un lema de OSHB, con su letra y sin los prefijos:
 * «b/7225» → ["7225"], «1254 a» → ["1254a"], «c/d/1961» → ["1961"],
 * «m/1035+» → ["1035"]. Las letras antes de «/» son prefijos (preposición,
 * artículo, conjunción) y no se buscan; pero una palabra que es SOLO la
 * partícula (לוֹ = «l», וְלָהֶם = «c/l») lleva a la entrada de esa partícula.
 * Acepta los lemas de todos los tokens de una palabra
 * (`WordAnalysis.oshbLemmas`), sin repetir.
 */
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

/** El texto de una parte, sin tipos (para medir y para buscar). */
export function lexiconPartText(p: LexiconPart): string {
    return p.t.map((r) => (typeof r === 'string' ? r : r[1])).join('');
}
