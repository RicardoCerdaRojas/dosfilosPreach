import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { parseSermonDocument, runsText } from '@dosfilos/domain';
import { diaDeHoy } from '../cupo';

/**
 * Los sermones publicados de un usuario, para una aplicación a la que él dio
 * permiso (ADR-054). Sale lo que se predica: título, pasajes, fechas y el texto
 * limpio. No salen exégesis, notas, lugares, informes ni autoría.
 */
export const VERSION_DEL_CONTRATO = 1;
const TOPE = 500;

export interface Bloque { id: string; kind: 'heading' | 'paragraph' | 'quote' | 'list'; text: string }
type Datos = Record<string, any>;

/**
 * Títulos de secciones que no se predican, en los dos idiomas de la app. Los
 * inequívocos valen también con algo detrás («Notas del predicador (no leer)»);
 * los cortos solo solos: «Fuentes: el agua viva» se predica.
 */
const INEQUIVOCOS = [
    'notas? (del|para el|al) (predicador|pastor)', 'mis notas', 'notas (personales|privadas|exeg[eé]ticas|de preparaci[oó]n|de trabajo|para m[ií])',
    "((preacher|pastor|speaker)(['’]?s)?|my|personal|private|exegetical) notes",
    'bibliograf[ií]a', 'bibliography', 'fuentes consultadas', 'sources consulted', 'consulted sources', 'works cited', 'referencias bibliogr[aá]ficas',
].join('|');
const SECCION_DE_TRABAJO = new RegExp(`^(?:(?:${INEQUIVOCOS})(?![\\p{L}]).*|notas?|notes?|fuentes|sources|referencias|references)$`, 'iu');

/** Un título para comparar: sin formato, entidades, emoji, número (arábigo o romano) ni signos al borde. */
const tituloPelado = (t: string): string => limpio(t.replace(/&nbsp;|&#160;|&#xa0;/gi, ' ')).normalize('NFKC').replace(/[*_`\\]/g, '').replace(/\s+/g, ' ')
    .replace(/^[^\p{L}]*(?:[ivxlc]+[.)]\s+)?[^\p{L}]*|[^\p{L}]+$/giu, '');

/**
 * Saca esas secciones, de su título al siguiente de igual o mayor nivel. Sobre
 * el markdown y no sobre los bloques: `parseSermonDocument` junta en el nivel 3
 * todo lo más hondo, y un `####` dentro de unas notas `###` las daba por
 * terminadas (salía lo privado). Una línea entera en negrita cuenta como el
 * título más hondo. También salen las notas al pie. Ante la duda, no sale.
 */
function sinSeccionesDeTrabajo(contenido: string): string {
    let saltando: number | null = null;
    return contenido.replace(/\r\n?/g, '\n').replace(/<br\s*\/?>/gi, '\n')
        .replace(/<h([1-6])\b[^>]*>([^\n]*?)<\/h\1>/gi, (_t, n: string, titulo: string) => `\n${'#'.repeat(Number(n))} ${titulo}\n`)
        .split('\n').filter(linea => {
            if (/^\s*\[\^[^\]]+\]:/.test(linea)) return false;
            const h = /^\s*(#{1,6})\s+(.*)$/.exec(linea);
            const negrita = h ? null : /^\s*(?:\*\*|__)([^*_]+)(?:\*\*|__)\s*:?\s*$/.exec(linea);
            if (h || negrita) {
                const nivel = h ? h[1]!.length : 7;
                if (saltando !== null && nivel <= saltando) saltando = null;
                if (saltando === null && SECCION_DE_TRABAJO.test(tituloPelado(h ? h[2]! : negrita![1]!))) saltando = nivel;
            }
            return saltando === null;
        }).join('\n').replace(/\[\^[^\]]+\]/g, '');
}

function limpio(texto: string): string {
    return texto
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        // Las marcas de fuente de la prosa: «[3]», «[2, 5]».
        .replace(/\s?\[\d+(?:\s*[,–-]\s*\d+)*\]/g, '')
        .replace(/<\/?[a-z][^>]*>/gi, '')
        .replace(/[ \t]+/g, ' ')
        .trim();
}

export function bloquesDelSermon(contenido: string): Bloque[] {
    const bloques: Omit<Bloque, 'id'>[] = [];
    for (const b of parseSermonDocument(sinSeccionesDeTrabajo(contenido.replace(/<!--[\s\S]*?(?:-->|$)/g, '')))) {
        const text = b.kind === 'heading' || b.kind === 'paragraph' ? runsText(b.runs)
            : b.kind === 'quote' ? b.paragraphs.map(runsText).join('\n')
                : b.items.map(i => `- ${runsText(i)}`).join('\n');
        if (limpio(text)) bloques.push({ kind: b.kind, text: limpio(text) });
    }
    return bloques.map((b, i) => ({ id: `b${i}`, ...b }));
}

/** Cambia si cambia lo que se lee; no si cambia una negrita. */
export const huellaDelTexto = (bloques: Bloque[]): string =>
    createHash('sha256').update(bloques.map(b => `${b.kind}:${b.text.replace(/\s+/g, ' ')}`).join('\n')).digest('hex');

const fecha = (v: unknown): Date | null => {
    const d = v && typeof (v as { toDate?: unknown }).toDate === 'function' ? (v as { toDate(): Date }).toDate() : v instanceof Date ? v : null;
    return d && !Number.isNaN(d.getTime()) ? d : null;
};

/** El día guardado: medianoche UTC exacta es una fecha sin hora (regla de `storedDay`); otra, su día en Chile. */
function dia(v: unknown): string | undefined {
    const d = fecha(v);
    if (!d) return undefined;
    return d.getTime() % 86_400_000 === 0 ? d.toISOString().slice(0, 10) : diaDeHoy(d);
}

const textos = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : []);

export interface Ficha {
    id: string; title: string; passages: string[]; publishedAt: string; contentHash: string;
    preachedOn?: string; scheduledFor?: string; series?: { id: string; title: string }; versionLabel?: string;
}

function ficha(id: string, d: Datos, series: Map<string, string>): Ficha | null {
    const publicado = fecha(d.publishedAt) ?? fecha(d.updatedAt);
    const bloques = bloquesDelSermon(typeof d.content === 'string' ? d.content : '');
    if (!publicado || bloques.length === 0 || typeof d.title !== 'string' || !d.title.trim()) return null;
    const predicado = [dia(d.lastPreachedAt), ...(Array.isArray(d.preachingHistory) ? d.preachingHistory : []).map((p: Datos) => dia(p?.date))]
        .filter((x): x is string => !!x).sort().at(-1);
    const programado = dia(d.scheduledDate);
    const serie = typeof d.seriesId === 'string' ? series.get(d.seriesId) : undefined;
    return {
        id, title: d.title.trim(), passages: textos(d.bibleReferences), publishedAt: publicado.toISOString(), contentHash: huellaDelTexto(bloques),
        ...(predicado ? { preachedOn: predicado } : {}),
        ...(programado ? { scheduledFor: programado } : {}),
        ...(serie ? { series: { id: d.seriesId, title: serie } } : {}),
        ...(typeof d.versionLabel === 'string' && d.versionLabel ? { versionLabel: d.versionLabel } : {}),
    };
}

const CAMPOS = ['title', 'content', 'bibleReferences', 'publishedAt', 'updatedAt', 'scheduledDate', 'preachingHistory', 'lastPreachedAt', 'seriesId', 'versionLabel', 'sourceSermonId'];

/** La lista, del más nuevo al más viejo. De un par viejo borrador–copia, los dos publicados, queda la copia. */
export async function listarSermones(db: Firestore, uid: string): Promise<Ficha[]> {
    const [sermones, series] = await Promise.all([
        db.collection('sermons').where('userId', '==', uid).where('status', '==', 'published').select(...CAMPOS).get(),
        db.collection('series').where('userId', '==', uid).get(),
    ]);
    const titulos = new Map<string, string>(series.docs.map(s => [s.id, String(s.data()?.title ?? '').trim()] as const).filter(([, t]) => t));
    const copiados = new Set(sermones.docs.map(s => s.data()?.sourceSermonId).filter(Boolean));
    return sermones.docs
        .filter(s => !copiados.has(s.id))
        .map(s => ficha(s.id, s.data() as Datos, titulos))
        .filter((f): f is Ficha => !!f)
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
        .slice(0, TOPE);
}

/** El texto de un sermón PROPIO y publicado. Ajeno, borrador o inexistente: null, sin decir cuál. */
export async function leerSermon(db: Firestore, uid: string, id: string) {
    const d = (await db.collection('sermons').doc(id).get()).data() as Datos | undefined;
    if (!d || d.userId !== uid || d.status !== 'published') return null;
    const blocks = bloquesDelSermon(typeof d.content === 'string' ? d.content : '');
    if (blocks.length === 0) return null;
    return { schemaVersion: VERSION_DEL_CONTRATO, id, title: String(d.title ?? '').trim(), passages: textos(d.bibleReferences), contentHash: huellaDelTexto(blocks), blocks };
}

/** Quién es, sin su identificador interno: uno estable que no sirve para nada más. */
export async function duenoPara(db: Firestore, uid: string): Promise<{ id: string; name: string }> {
    const nombre = (await db.collection('users').doc(uid).get()).data()?.displayName;
    return {
        id: createHash('sha256').update(`catalogo:${uid}`).digest('hex').slice(0, 32),
        name: typeof nombre === 'string' && nombre.trim() ? nombre.trim() : 'Dos Filos Preach',
    };
}
