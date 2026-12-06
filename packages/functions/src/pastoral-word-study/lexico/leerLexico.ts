import { citasDeTexto } from '../../library/pasajes/refsDeTexto';
import {
    carpetaDelLibro,
    clavesDeLaPalabra,
    greekLexiconShard,
    hebrewLexiconShard,
    palabrasQueCuentan,
    textoDeEntrada,
    ubicarPalabra,
    LARGO_PARA_EL_ASISTENTE,
    type LexiconArticle,
    type LexiconShard,
    type PalabraDelCapitulo,
    type Ubicacion,
} from './lexicoDelTexto';

/**
 * Fase 5d de confesiones (D17, D18, D22): la entrada de Abbott-Smith o del BDB
 * de una palabra del estudio pastoral, leída de los mismos JSON que sirve el
 * sitio a la ficha de palabra (`language-data/v1/…`).
 *
 * Nunca bloquea el análisis: si la referencia no se entiende o la palabra no
 * se ubica, no hay lectura; si la red falla o tarda más de 8 s, tampoco, y
 * además lo marca como fallo para no guardar el análisis en la caché.
 */

export const BASE_DE_DATOS = process.env.LANGUAGE_DATA_BASE_URL ?? 'https://dosfilosapp.web.app/language-data/v1';

/** Lo que el análisis guarda del léxico consultado (D20): basta para dibujar la entrada en el panel. */
export interface LexicoConsultado {
    readonly fuente: 'abbott-smith' | 'bdb';
    readonly idioma: 'gr' | 'he';
    /** Lemas de MorphGNT o Strong de OSHB, como los pide el bloque de la ficha. */
    readonly claves: string[];
    /** El lema del léxico (el de la primera entrada). */
    readonly lema: string;
    /** «completa» si alguna entrada lo es; «esquema» si todas son esquema de sentidos. */
    readonly estado: 'completa' | 'esquema';
    /** Cómo se ubicó la palabra en el texto (para la telemetría). */
    readonly ubicadaPor: Ubicacion['por'];
}

export interface LecturaDelLexico extends LexicoConsultado {
    /** El texto que lee el asistente: cada entrada con su rótulo, recortado. */
    readonly texto: string;
}

type Fetch = (url: string) => Promise<Response>;

/** Caché por instancia. Los capítulos pesan hasta ~1 MB: se guardan pocos. */
const MAXIMO_EN_CACHE = 80;
const cache = new Map<string, Promise<unknown>>();

function leerJson<T>(url: string, fetchImpl: Fetch): Promise<T | null> {
    const enCache = cache.get(url);
    if (enCache) return enCache as Promise<T | null>;
    const pedido = (async () => {
        const res = await fetchImpl(url);
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`language-data ${url}: HTTP ${res.status}`);
        // El hosting reescribe una ruta inexistente a index.html con 200.
        if (!(res.headers.get('content-type') ?? '').includes('json')) return null;
        return (await res.json()) as T;
    })().catch((err) => {
        cache.delete(url); // un fallo de red no se queda guardado
        throw err;
    });
    cache.set(url, pedido);
    if (cache.size > MAXIMO_EN_CACHE) cache.delete(cache.keys().next().value!);
    return pedido;
}

/** Solo para pruebas. */
export function vaciarCacheDelLexico(): void {
    cache.clear();
}

async function entradaDe(clave: string, idioma: 'gr' | 'he', base: string, fetchImpl: Fetch): Promise<LexiconArticle | null> {
    const archivo = idioma === 'gr' ? `gr/${greekLexiconShard(clave)}` : `he/${hebrewLexiconShard(clave)}`;
    const shard = await leerJson<LexiconShard>(`${base}/lexicon/${archivo}.json`, fetchImpl);
    const id = shard?.claves[clave];
    return id ? shard!.entradas[id] ?? null : null;
}

/**
 * El resultado: la lectura, o null si la palabra no tiene entrada. `fallo`
 * distingue «no hay entrada» de «no se pudo leer» (red caída, tiempo
 * agotado): un análisis hecho con un fallo NO se guarda en la caché
 * compartida, para que el siguiente pedido lo intente de nuevo.
 */
export interface ResultadoDelLexico {
    readonly lectura: LecturaDelLexico | null;
    readonly fallo: boolean;
}

/** Tope de un pedido al hosting y de toda la lectura: el análisis no espera más que esto. */
const PLAZO_DE_UN_PEDIDO_MS = 4000;
export const PLAZO_DE_LA_LECTURA_MS = 8000;

const sinFallo = (lectura: LecturaDelLexico | null): ResultadoDelLexico => ({ lectura, fallo: false });

export async function leerLexicoDeLaPalabra(
    args: { verseRef: string; word: string; lemma: string; language: 'greek' | 'hebrew' },
    deps: { fetchImpl?: Fetch; base?: string; plazoMs?: number } = {},
): Promise<ResultadoDelLexico> {
    const fetchImpl: Fetch = deps.fetchImpl ?? ((url) => fetch(url, { signal: AbortSignal.timeout(PLAZO_DE_UN_PEDIDO_MS) }));
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const agotado = new Promise<ResultadoDelLexico>((ok) => {
        reloj = setTimeout(() => {
            console.warn('[analyzeWordPastorally] el léxico tardó demasiado; sigue sin él');
            ok({ lectura: null, fallo: true });
        }, deps.plazoMs ?? PLAZO_DE_LA_LECTURA_MS);
    });
    const lectura = leer(args, fetchImpl, deps.base ?? BASE_DE_DATOS).then(sinFallo, (err) => {
        console.warn('[analyzeWordPastorally] no se pudo leer el léxico; sigue sin él', err);
        return { lectura: null, fallo: true };
    });
    try {
        return await Promise.race([lectura, agotado]);
    } finally {
        clearTimeout(reloj);
    }
}

async function leer(
    args: { verseRef: string; word: string; lemma: string; language: 'greek' | 'hebrew' },
    fetchImpl: Fetch,
    base: string,
): Promise<LecturaDelLexico | null> {
    const idioma = args.language === 'greek' ? 'gr' : 'he';
    const lemaDe = async (p: PalabraDelCapitulo) => {
        if (idioma === 'gr') return p.l;
        for (const c of clavesDeLaPalabra(p, 'he')) {
            const e = await entradaDe(c, 'he', base, fetchImpl);
            if (e) return e.lema;
        }
        return null;
    };

    // «2 Pedro 2:1-3», «Jonás 1:3», «Juan 3», «Romanos 7:24-8:1» (dos citas): se prueban en orden.
    let ubicacion: Ubicacion | null = null;
    for (const cita of citasDeTexto(args.verseRef, { exigirMayuscula: false })) {
        const carpeta = carpetaDelLibro(cita.libro, idioma);
        if (!carpeta) continue;
        const capitulo = await leerJson<{ words: PalabraDelCapitulo[] }>(`${base}/${idioma}/${carpeta}/${cita.capitulo}.json`, fetchImpl);
        if (!capitulo?.words?.length) continue;
        ubicacion = await ubicarPalabra({
            palabras: capitulo.words,
            versiculos: cita.versiculos,
            palabra: args.word,
            lemaDelAsistente: args.lemma,
            lemaDe,
        });
        if (ubicacion) break;
    }
    if (!ubicacion) return null;

    const claves = [...new Set(palabrasQueCuentan(ubicacion.palabras, args.lemma).flatMap((p) => clavesDeLaPalabra(p, idioma)))];
    const entradas: LexiconArticle[] = [];
    const conEntrada: string[] = [];
    for (const c of claves) {
        const e = await entradaDe(c, idioma, base, fetchImpl);
        if (!e) continue;
        conEntrada.push(c);
        if (!entradas.some((x) => x.id === e.id)) entradas.push(e);
    }
    if (!entradas.length) return null;

    const nombre = idioma === 'gr' ? 'Abbott-Smith (1922)' : 'BDB (1906)';
    const porEntrada = Math.floor(LARGO_PARA_EL_ASISTENTE / entradas.length);
    const texto = entradas.map((e) => {
        const rotulo = e.estado === 'esquema'
            ? `${nombre} — ESQUEMA DE SENTIDOS (esta entrada no trae citas)`
            : `${nombre} — entrada completa`;
        return `[${rotulo}]\n${textoDeEntrada(e, porEntrada)}`;
    }).join('\n\n');
    return {
        fuente: idioma === 'gr' ? 'abbott-smith' : 'bdb',
        idioma,
        claves: conEntrada,
        lema: entradas[0]!.lema,
        estado: entradas.some((e) => e.estado === 'completa') ? 'completa' : 'esquema',
        ubicadaPor: ubicacion.por,
        texto,
    };
}
