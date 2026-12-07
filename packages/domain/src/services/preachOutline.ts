/**
 * El bosquejo de un movimiento (C7 de la fase Púlpito premium; rehecho el
 * 2026-12-07 tras la prueba del fundador en el iPad).
 *
 * Muchos pastores preparan en manuscrito y predican desde el bosquejo: el
 * manuscrito les da seguridad y el bosquejo les deja mirar a la gente. El
 * bosquejo se DERIVA del mismo texto, sin pedirle nada al pastor, leyendo la
 * estructura con que se escribe un sermón expositivo:
 *
 * - `### Lectura: Esdras 4:21, 24` → una línea con la cita; los versículos
 *   (`**21** Ahora, pues…`) no se repiten. Antes salían «21», «24» sueltos.
 * - Un párrafo entero en negrita y cursiva → la IDEA del punto (lo más grande).
 *   En la sección «Proposición», su primer párrafo, sea como sea.
 * - Un párrafo entero en negrita, o que empieza en negrita (`**X**.`,
 *   `**X:** texto`) → subpunto numerado.
 * - Una cita en negrita (`***"…"***`) → cita breve, bajo su subpunto. Otra
 *   frase en negrita de tres palabras o más → idea sin número.
 * - `> **…**` → la frase para recordar.
 * - Ilustración y Palabras clave → una línea cada una.
 * - Cita de autoridad → el autor y, debajo, la cita entera; Referencias
 *   cruzadas → cada referencia con su versículo. Se leen tal cual desde el
 *   púlpito: con sólo el autor o sólo la referencia el pastor volvía al
 *   manuscrito (prueba del fundador, 2026-12-07).
 * - Implicaciones → viñetas; Transición → no va.
 * - La prosa sin negrita no va. Una sección que EMPIEZA en prosa (Dónde vamos,
 *   Llamado final) muestra su primera oración, para no quedar en un rótulo.
 */
import {
    clip,
    firstSentence,
    OUTLINE_CITATION_MAX,
    OUTLINE_VERBATIM_MAX,
    parseSections,
    stripInline,
    stripVerseMarks,
    authorName,
    refIn,
    splitAuthorities,
    splitReference,
    VERSE_LINE,
    type Block,
    type Section,
} from './preachOutlineText';

export { OUTLINE_CITATION_MAX, OUTLINE_CUE_MAX } from './preachOutlineText';

export type OutlineItem =
    | { kind: 'heading'; text: string }
    | { kind: 'reading'; label: string; text: string }
    | { kind: 'thesis'; text: string }
    | { kind: 'idea'; text: string; ordinal?: string }
    | { kind: 'point'; text: string; ordinal?: string; label?: string }
    | { kind: 'citation'; text: string }
    /** Lo que se lee TAL CUAL (la cita de autoridad): legible, no atenuado. */
    | { kind: 'verbatim'; text: string }
    | { kind: 'keyline'; text: string }
    | { kind: 'support'; label: string; text: string }
    | { kind: 'cue'; text: string };

/** Menos palabras que esto en negrita, dentro de un párrafo, es énfasis. */
const IDEA_MIN_WORDS = 3;
const words = (text: string) => text.split(' ').filter(Boolean).length;

export type OutlineSectionKind = 'reading' | 'illustration' | 'keywords' | 'authority' | 'crossrefs' | 'implications' | 'transition' | 'body';

/** Qué clase de sección es, por su subtítulo (en español o en inglés). */
export function outlineSectionKind(heading: string | null): OutlineSectionKind {
    const h = stripInline(heading ?? '').toLowerCase();
    if (/^(lectura|reading)\b/.test(h)) return 'reading';
    if (/^(ilustraci[oó]n|illustration)\b/.test(h)) return 'illustration';
    if (/^(palabras? clave|key ?words?)\b/.test(h)) return 'keywords';
    if (/^(cita de autoridad|authority)\b/.test(h)) return 'authority';
    if (/^(referencias? cruzadas?|cross[- ]?references?)\b/.test(h)) return 'crossrefs';
    if (/^(implicaci[oó]n|implicaciones|aplicaci[oó]n|aplicaciones|implications?|applications?)\b/.test(h)) return 'implications';
    if (/^(transici[oó]n|transition)\b/.test(h)) return 'transition';
    return 'body';
}

/** «Ilustración: El semáforo en rojo» → ['Ilustración', 'El semáforo en rojo']. */
function splitLabel(heading: string): [string, string] {
    const plain = stripInline(heading);
    const i = plain.indexOf(':');
    return i < 0 ? [plain, ''] : [plain.slice(0, i).trim(), plain.slice(i + 1).trim()];
}

const QUOTE_OPENERS = /^["“«'‘]/;
/** Un párrafo ENTERO en negrita y cursiva, sin otra marca de negrita adentro. */
const WHOLE_THESIS = /^\*\*\*((?:(?!\*\*)[\s\S])+?)\*\*\*[.!?]?$/;
/** Un párrafo ENTERO en negrita: `**Primero** y ***segundo***` no lo es. */
const WHOLE_BOLD = /^\*\*(?!\*)((?:(?!\*\*)[\s\S])+?)\*\*[.!?]?$/;
/** El párrafo empieza en negrita: `**X** …`, `**X**. …`, `**X:** …`, `***X.*** …`. */
const LEAD = /^(\*\*\*?)(?!\*)([^*]+?)\1([.,;:!?]?)\s+(?=\S)/;
/** El rótulo genérico de cada implicación: no dice nada nuevo. */
const GENERIC_LABEL = /^\*\*(?:implicaci[oó]n|aplicaci[oó]n|implication|application)[^*:]{0,20}:\*\*\s*/i;
/** La proposición es la idea central del sermón: va completa y grande. */
const PROPOSITION = /^(proposici[oó]n|tesis|idea central|proposition|big idea)\b/i;

const citation = (text: string): OutlineItem => ({ kind: 'citation', text: clip(text, OUTLINE_CITATION_MAX) });
const paras = (s: Section) => s.blocks.flatMap((b) => (b.type === 'para' || b.type === 'quote' ? [b.raw] : []));
const listItems = (s: Section) => s.blocks.flatMap((b) => (b.type === 'list' ? b.items.map((i) => i.raw) : []));

function supportSection(kind: OutlineSectionKind, s: Section): OutlineItem[] {
    const [label, rest] = splitLabel(s.heading ?? '');
    switch (kind) {
        case 'reading': {
            // Sólo la cita va en la línea; lo que siga (si el manuscrito no
            // abre otra sección para la exposición) se lee como cuerpo.
            let text = rest;
            let blocks = s.blocks;
            const first = blocks[0];
            if (!text && first?.type === 'para' && !VERSE_LINE.test(first.raw.trim()) && stripInline(first.raw).length <= 40) {
                text = stripInline(first.raw);
                blocks = blocks.slice(1);
            }
            return [{ kind: 'reading', label, text }, ...bodySection({ heading: null, blocks }, false)];
        }
        case 'illustration': {
            const para = s.blocks.find((b): b is Extract<Block, { type: 'para' }> => b.type === 'para');
            const text = rest || (para ? firstSentence(para.raw) : '');
            return text ? [{ kind: 'support', label, text }] : [];
        }
        case 'keywords': {
            const sources = listItems(s).length ? listItems(s) : paras(s);
            return sources.map((raw): OutlineItem => {
                const [word, original] = stripInline(raw).split(/\s+—\s+/);
                return { kind: 'support', label, text: original ? `${word} · ${original}` : clip(word!, OUTLINE_CITATION_MAX) };
            });
        }
        case 'authority': {
            // Cada cita con su autor en la línea y la cita entera debajo,
            // aunque la atribución venga en otro párrafo.
            const blocks = s.blocks.flatMap((b) => (b.type === 'list' ? b.items.map((i) => i.raw) : [b.raw])).map(stripInline);
            return splitAuthorities(blocks).flatMap(({ quote, author }): OutlineItem[] =>
                author
                    ? [
                          { kind: 'support', label, text: clip(authorName(author), OUTLINE_CITATION_MAX) },
                          { kind: 'verbatim', text: clip(quote, OUTLINE_VERBATIM_MAX) },
                      ]
                    : [{ kind: 'support', label, text: clip(quote, OUTLINE_VERBATIM_MAX) }],
            );
        }
        case 'crossrefs': {
            // Cada referencia con su versículo, en su renglón y en el orden
            // del texto (el hilo es el orden). La línea que presenta un
            // versículo («Lo que dice el profeta:») no va, pero si nombra la
            // cita («Como dice el salmista (Salmo 23:1):») se la presta al
            // versículo que sigue.
            let pendingRef: string | null = null;
            const lines = s.blocks
                .flatMap((b) => (b.type === 'list' ? b.items.map((i) => i.raw) : [b.raw]))
                .flatMap((raw): OutlineItem[] => {
                    const plain = stripInline(stripVerseMarks(raw));
                    if (/:$/.test(plain)) {
                        pendingRef = refIn(plain);
                        return [];
                    }
                    const { ref, verse } = splitReference(plain);
                    const cite = ref ?? pendingRef;
                    pendingRef = null;
                    const text = clip(verse, OUTLINE_VERBATIM_MAX);
                    if (!text) return cite ? [{ kind: 'point', text: cite }] : [];
                    // En viñeta, como las implicaciones: con una línea de apoyo
                    // («Ilustración · …») a continuación parecía otra referencia.
                    return [cite ? { kind: 'point', label: cite, text } : { kind: 'point', text }];
                });
            return lines.length ? [{ kind: 'heading', text: label }, ...lines] : [];
        }
        case 'implications': {
            const sources = listItems(s).length ? listItems(s) : paras(s);
            const points = sources
                .map((raw) => firstSentence(raw.replace(GENERIC_LABEL, '')))
                .filter(Boolean)
                .map((text): OutlineItem => ({ kind: 'point', text }));
            return points.length ? [{ kind: 'heading', text: stripInline(s.heading ?? '') }, ...points] : [];
        }
        default:
            // La transición no va.
            return [];
    }
}

function bodySection(s: Section, withCue = true): OutlineItem[] {
    const items: OutlineItem[] = [];
    let ordinal = 0;
    const idea = (text: string) => items.push({ kind: 'idea', text, ordinal: String(++ordinal) });
    let pendingThesis = PROPOSITION.test(stripInline(s.heading ?? ''));
    let cue: string | null = null;

    s.blocks.forEach((b, index) => {
        if (b.type === 'list') {
            for (const item of b.items) {
                const text = stripInline(item.raw);
                if (text) items.push(item.ordinal ? { kind: 'point', text, ordinal: item.ordinal } : { kind: 'point', text });
            }
            return;
        }
        if (b.type === 'quote') {
            const raw = stripVerseMarks(b.raw.trim());
            const text = stripInline(raw);
            if (!text) return;
            const keyline = (WHOLE_THESIS.test(raw) || WHOLE_BOLD.test(raw)) && !QUOTE_OPENERS.test(text);
            items.push(keyline ? { kind: 'keyline', text } : citation(text));
            return;
        }
        const raw = b.raw.trim();
        if (VERSE_LINE.test(raw)) return;
        if (pendingThesis) {
            pendingThesis = false;
            items.push({ kind: 'thesis', text: stripInline(raw) });
            return;
        }
        const whole = WHOLE_THESIS.exec(raw) ?? WHOLE_BOLD.exec(raw);
        if (whole) {
            const text = stripInline(whole[1]!);
            if (QUOTE_OPENERS.test(text)) items.push(citation(text));
            else if (WHOLE_THESIS.test(raw)) items.push({ kind: 'thesis', text });
            // «**Puntos del sermón:**» rotula lo que sigue: no es una idea.
            else if (text.endsWith(':')) items.push({ kind: 'heading', text: text.slice(0, -1).trim() });
            else idea(text);
            return;
        }

        let rest = raw;
        /** Lo que ya se ve de este párrafo: la negrita que lo repite no va. */
        let shown = '';
        const lead = LEAD.exec(raw);
        const label = lead ? stripInline(lead[2]!) : '';
        const punct = lead?.[3] ?? '';
        const sep = label.endsWith(':') ? ':' : /[:,;]/.test(punct) ? punct : '';
        if (lead && QUOTE_OPENERS.test(label)) {
            items.push(citation(label));
            rest = raw.slice(lead[0].length);
        } else if (lead && sep) {
            // «**Primero:** estudiar la Palabra.» → el rótulo con su texto.
            const base = label.replace(/:$/, '');
            rest = raw.slice(lead[0].length);
            if (PROPOSITION.test(base)) {
                shown = stripInline(rest);
                items.push({ kind: 'thesis', text: shown });
            } else {
                shown = `${base}${sep} ${firstSentence(rest)}`;
                idea(shown);
            }
        } else if (lead && (words(label) >= 2 || /[.!?]$/.test(label + punct))) {
            idea(label);
            rest = raw.slice(lead[0].length);
        } else if (index === 0 && withCue) {
            cue = raw;
            shown = firstSentence(raw);
        }
        for (const m of rest.matchAll(/\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*/g)) {
            const text = stripInline(m[1] ?? m[2]!);
            // Una palabra o dos en negrita es énfasis, entre comillas o no.
            if (words(text) < IDEA_MIN_WORDS || shown.includes(text)) continue;
            items.push(QUOTE_OPENERS.test(text) ? citation(text) : { kind: 'idea', text });
        }
    });

    if (cue !== null) items.unshift({ kind: 'cue', text: firstSentence(cue) });
    return items;
}

export function buildOutline(body: string): OutlineItem[] {
    const items: OutlineItem[] = [];
    for (const s of parseSections(body)) {
        const kind = outlineSectionKind(s.heading);
        if (kind !== 'body') {
            items.push(...supportSection(kind, s));
            continue;
        }
        const content = bodySection(s);
        if (s.heading !== null && content.length) items.push({ kind: 'heading', text: stripInline(s.heading) });
        items.push(...content);
    }
    return items;
}
