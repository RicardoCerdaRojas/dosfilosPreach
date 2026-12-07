/**
 * Lectura del manuscrito para el bosquejo (`preachOutline.ts`): texto plano,
 * recortes, primera oración y el cuerpo en secciones `###`.
 */
import { decodeMarkdownText } from './sermonReading';

/** Largo máximo de un pie: es para reconocer el párrafo, no para leerlo. */
export const OUTLINE_CUE_MAX = 140;
/** Una cita breve: lo justo para recordar qué se lee. */
export const OUTLINE_CITATION_MAX = 90;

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

/** Un versículo del pasaje: `**21** Ahora, pues…`. */
export const VERSE_LINE = /^\*\*\d+\*\*\s/;
/** Los números de versículo dentro de una cita (`> **5** Y salió…`) no se leen. */
export const stripVerseMarks = (raw: string) => raw.replace(/(^|\s)\*\*\d+\*\*(?=\s)/g, '$1').trim();
