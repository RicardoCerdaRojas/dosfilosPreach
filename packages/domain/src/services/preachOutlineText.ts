/**
 * Lectura del manuscrito para el bosquejo (`preachOutline.ts`): texto plano,
 * recortes, primera oración y el cuerpo en secciones `###`.
 */
import { decodeMarkdownText } from './sermonReading';

/** Largo máximo de un pie: es para reconocer el párrafo, no para leerlo. */
export const OUTLINE_CUE_MAX = 140;
/** Una cita breve: lo justo para recordar qué se lee. */
export const OUTLINE_CITATION_MAX = 90;
/**
 * Lo que se lee TAL CUAL desde el púlpito (la cita de autoridad, el versículo
 * de una referencia): recortado a 90 no se podía leer y el pastor volvía al
 * manuscrito (prueba del fundador, 2026-12-07). Este tope sólo frena lo que no
 * es una cita sino un párrafo.
 */
export const OUTLINE_VERBATIM_MAX = 280;

export const stripInline = (text: string) =>
    decodeMarkdownText(text)
        .replace(/<br\s*\/?>/gi, ' ')
        // El bosquejo es texto plano: el formato del editor no se lee (INLINE_FORMAT_RULE).
        .replace(/<\/?(?:u|b|strong|i|em|sup|sub)>/gi, '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        // Los marcadores de fuente `[1]` no se leen en el púlpito.
        .replace(/\s*\[\d+(?:,\s*\d+)*\]/g, '')
        .replace(/\*\*\*(.+?)\*\*\*/g, '$1')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1$2')
        // `_cursiva_`, pero no el guion bajo dentro de una palabra.
        .replace(/(^|[\s(«"“])_(?!\s)(.+?)_(?=[\s.,;:!?)»"”]|$)/g, '$1$2')
        // Lo que queda de marcas a medias (`***a***`, `***a** b*`, `****a****`)
        // es un asterisco pegado a una palabra: en texto plano no significa
        // nada, y en el iPad salía al comienzo del renglón (2026-12-07).
        .replace(/(^|\s)\*+(?=\S)|(?<=\S)\*+(?=\s|$)/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();

/** Recorta en un espacio, no a mitad de palabra («del re…»). */
export function clip(text: string, max: number): string {
    if (text.length <= max) return text;
    const cut = text.slice(0, max - 1);
    const space = cut.lastIndexOf(' ');
    return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd().replace(/[,;:]$/, '')}…`;
}

/**
 * La primera oración, recortada. Una comilla de cierre termina la oración
 * sólo si la precede el punto: `dice "amén" y sigue.` es UNA oración.
 */
export function firstSentence(text: string): string {
    const plain = stripInline(text);
    const m = /^(.+?[.!?…]["”»’']?)(\s|$)/.exec(plain);
    return clip((m ? m[1]! : plain).trim(), OUTLINE_CUE_MAX);
}

export type ListItem = { raw: string; ordinal?: string };
export type Block = { type: 'para'; raw: string } | { type: 'list'; items: ListItem[] } | { type: 'quote'; raw: string };
export interface Section {
    heading: string | null;
    blocks: Block[];
}

/** El cuerpo, en secciones `###` con sus párrafos, listas y citas (`>`). */
export function parseSections(body: string): Section[] {
    // El salto estándar (`\` al final del renglón) no se lee: el bosquejo
    // mostraba la barra suelta (revisión adversarial de LINE_BREAK_RULE).
    const lines = (body ?? '').replace(/\r\n/g, '\n').replace(/(?<!\\)\\(?=\n)/g, '').split('\n');
    const sections: Section[] = [{ heading: null, blocks: [] }];
    // Con `as`: `push` lo reasigna dentro de una clausura y TS no lo ve.
    let current = null as Block | null;
    const push = (block: Block) => {
        sections[sections.length - 1]!.blocks.push(block);
        current = block;
    };
    for (const raw of lines) {
        const line = raw.trim();
        const open = current as Block | null;
        if (!line) {
            // Una línea en blanco cierra el párrafo y la cita, no la lista: las
            // listas «sueltas» de markdown llevan aire entre ítems.
            if (open && open.type !== 'list') current = null;
            continue;
        }
        const heading = /^#{1,6}\s+(.+)$/.exec(line);
        if (heading) {
            sections.push({ heading: heading[1]!, blocks: [] });
            current = null;
            continue;
        }
        const bullet = /^[-*+]\s+(.+)$/.exec(line);
        const ordered = /^(\d+)[.)]\s+(.+)$/.exec(line);
        if (bullet || ordered) {
            const item: ListItem = ordered ? { raw: ordered[2]!, ordinal: ordered[1] } : { raw: bullet![1]! };
            if (open && open.type === 'list') open.items.push(item);
            else push({ type: 'list', items: [item] });
            continue;
        }
        const quote = /^>\s?(.*)$/.exec(line);
        if (quote) {
            if (open && open.type === 'quote') open.raw += ` ${quote[1]}`;
            else push({ type: 'quote', raw: quote[1]! });
            continue;
        }
        if (open && open.type === 'list' && /^\s/.test(raw)) {
            // Continuación sangrada de un ítem.
            open.items[open.items.length - 1]!.raw += ` ${line}`;
        } else if (open && open.type === 'para') {
            open.raw += ` ${line}`;
        } else {
            push({ type: 'para', raw: line });
        }
    }
    return sections.filter((s) => s.heading !== null || s.blocks.length > 0);
}

/** Sin las comillas que lo envuelven: `"Dios cuida."` → `Dios cuida.`. */
export const unquote = (text: string) => text.replace(/^["“«'‘]\s*/, '').replace(/\s*["”»'’]([.,;:]?)$/, '$1').trim();

/** Un versículo del pasaje: `**21** Ahora, pues…`. */
export const VERSE_LINE = /^\*\*\d+\*\*\s/;
/** Los números de versículo dentro de una cita (`> **5** Y salió…`) no se leen. */
export const stripVerseMarks = (raw: string) => raw.replace(/(^|\s)\*\*\d+\*\*(?=\s)/g, '$1').trim();

/**
 * Una cita bíblica: «Salmo 23:1», «1 Juan 4:19, 21», «Génesis 1:1-2:3»,
 * «Fil. 2:13», «San Juan 3:16», «II Corintios 5:17». Con capítulo Y
 * versículo: «Dios 3 veces» o «Romanos 8 lo resume así» no lo son.
 */
const BOOK = String.raw`(?:[1-3]\s?|I{1,3}\s)?(?:San\s)?[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+\.?`;
const CHAPTER_VERSE = String.raw`\d+:\d+(?:[-–]\d+(?::\d+)?)?(?:,\s?\d+(?:[-–]\d+)?)*`;
const REF = `${BOOK}\\s${CHAPTER_VERSE}`;
const LEADING = new RegExp(`^(${REF})`);
const TRAILING_PAREN = new RegExp(`\\s*\\(\\s*(${REF})\\s*\\)\\s*\\.?$`);
const TRAILING_DASH = new RegExp(`\\s+[—–-]\\s*(${REF})\\s*\\.?$`);
const ANYWHERE = new RegExp(`(${REF})`);

/** La cita que menciona una línea, donde esté (la que presenta un versículo). */
export const refIn = (plain: string): string | null => ANYWHERE.exec(plain)?.[1] ?? null;

/**
 * Un versículo con su cita: al final entre paréntesis, al final tras una
 * raya, o al comienzo. Un paréntesis que no es cita («(RVR1960)») no lo es:
 * antes le ganaba a la cita del comienzo (revisión adversarial, 2026-12-07).
 */
export function splitReference(raw: string): { ref: string | null; verse: string } {
    // La versión al final («(RVR1960)», «(NVI)») no se lee en voz alta.
    const plain = raw.replace(/\s*\([A-Z]{2,6}\d{0,4}\)\s*\.?$/, '');
    const tail = TRAILING_PAREN.exec(plain) ?? TRAILING_DASH.exec(plain);
    if (tail) return { ref: tail[1]!, verse: unquote(plain.slice(0, tail.index).trim()) };
    const lead = LEADING.exec(plain);
    if (lead) return { ref: lead[1]!, verse: unquote(plain.slice(lead[0].length).replace(/^[\s—–:;·.,-]+/, '').trim()) };
    return { ref: null, verse: unquote(plain) };
}

/**
 * Las citas de autoridad de una sección, cada una con su autor. La
 * atribución es la raya que sigue a la comilla de cierre (`"…" — Autor`) o un
 * párrafo que empieza con raya. Una raya DENTRO de la cita («La gracia —dice
 * Pablo— no…») no es la atribución; sin comillas en ningún lado, la última
 * raya sí.
 */
export function splitAuthorities(blocks: readonly string[]): { quote: string; author: string | null }[] {
    const out: { quote: string; author: string | null }[] = [];
    for (const plain of blocks) {
        const byline = /^[—–]\s*(.+)$/.exec(plain);
        const last = out[out.length - 1];
        if (byline && last && last.author === null) {
            last.author = byline[1]!;
            continue;
        }
        const quoted = /^(.*["”»’])\s*[—–]\s*([^"”»“«]+)$/.exec(plain);
        const bare = /["“”«»]/.test(plain) ? null : /^(.+)\s[—–]\s([^—–]+)$/.exec(plain);
        const m = quoted ?? bare;
        out.push(m ? { quote: unquote(m[1]!.trim()), author: m[2]!.trim() } : { quote: unquote(plain), author: null });
    }
    return out.filter((a) => a.quote);
}

/** «Juan Calvino, Comentario a Jonás, sobre 4:10.» → «Juan Calvino»: en el púlpito se dice quién. */
export const authorName = (byline: string) => byline.split(',')[0]!.replace(/\.$/, '').trim();
