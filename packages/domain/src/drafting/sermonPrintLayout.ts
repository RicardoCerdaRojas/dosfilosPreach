import { parseSermonDocument, runsText, sermonBibliographyEntries, type InlineRun } from './sermonDocument';
import { aggregateRequiredAttributions } from '../services/aggregateRequiredAttributions';
import { rangosConRaya } from '../exegesis/services/rangeDash';
import type { Sermon } from '../entities/Sermon';
import type { SermonPrintOptions } from './sermonPrint';

/**
 * El sermón IMPRESO, como lo dibujan el Word y el PDF.
 *
 * Diseño aprobado por el fundador el 2026-11-29 (muestra v4 sobre «Todo lo
 * que pidiereis al Padre en mi nombre»): el formato de los trabajos
 * exegéticos —Times New Roman, portada en hoja propia, carta— con los títulos
 * en el dorado del logo de Preach. Reemplaza al de Garamond y color vino
 * (2026-10-03).
 *
 * Lo que vive aquí y no en cada exportador: qué es cada bloque (un versículo,
 * una frase destacada, un extracto de un libro), las comillas tipográficas y
 * dónde conviene saltar de página. Los dos exportadores leían el markdown cada
 * uno a su manera y divergían; un cambio de diseño se hace una vez.
 */

/**
 * Colores de la hoja, en hexadecimal sin `#`.
 *
 * El dorado del logo (#CD8E33) da 2,8:1 sobre blanco y no llega a AA como
 * texto: el texto dorado usa el mismo tono oscurecido hasta 4,52:1. El del
 * logo queda para líneas y barras, que son decorativas.
 */
export const SERMON_PRINT_COLORS = {
    /** Títulos y referencias: dorado del logo oscurecido hasta AA (4,52:1). */
    accentText: '9D6D27',
    /** Dorado exacto del logo: líneas, barras y viñetas. */
    accentRule: 'CD8E33',
    /** Gris de «PREACH» en el logo (7,5:1): portada, cornisa, notas. */
    muted: '555555',
    ink: '000000',
} as const;

/** Un tramo de texto impreso: el del editor más lo que agrega la impresión. */
export interface PrintRun extends InlineRun {
    /** En el dorado de los títulos (una referencia, un número de versículo). */
    accent?: boolean;
    /** En el gris de las notas (para qué se usó una fuente). */
    muted?: boolean;
    /** Más chico y en alto (el número de un versículo). */
    superscript?: boolean;
}

export type SermonPrintListStyle = 'plain' | 'crossReferences' | 'sources' | 'attributions';

export type SermonPrintBlock =
    /** `text` para buscar (qué sección es); `runs` para dibujar, con su cursiva. */
    | { kind: 'heading'; level: 1 | 2 | 3; text: string; runs: PrintRun[] }
    | { kind: 'paragraph'; runs: PrintRun[] }
    /** Párrafos «**13** Y todo lo que…»: el texto bíblico que el pastor pegó, uno por versículo. */
    | { kind: 'verses'; verses: Array<{ number: string; runs: PrintRun[] }> }
    /** `> **Juan 14:13** — texto`: el pasaje de un punto, con su referencia. */
    | { kind: 'passage'; reference: string; runs: PrintRun[] }
    /** `> «…»` + `> — Autor, Título [id]`: un extracto de un libro (citas ancladas). */
    | { kind: 'excerpt'; paragraphs: PrintRun[][]; attribution: PrintRun[] | null }
    /** Cualquier otro `>`: la frase que el pastor quiere que se recuerde. */
    | { kind: 'highlight'; runs: PrintRun[] }
    | { kind: 'list'; ordered: boolean; start: number; items: PrintRun[][]; style: SermonPrintListStyle };

export interface SermonPrintCover {
    /** «SERIE · NOMBRE» o «SERMÓN». */
    label: string;
    title: string;
    passage: string | null;
    author: string | null;
    date: string | null;
}

export interface SermonPrintDocument {
    cover: SermonPrintCover;
    blocks: SermonPrintBlock[];
}

/**
 * Una referencia bíblica con la forma «Libro 1:2» (abreviada o no). En los
 * lugares donde se busca —la cabeza en negrita de una cita, el paréntesis que
 * cierra una referencia cruzada— la forma alcanza: `BIBLE_REF_PATTERN` no
 * reconoce todas las abreviaturas que usan los pastores («Flp»).
 */
const REFERENCIA = String.raw`(?:[1-3]\s?)?[A-ZÁÉÍÓÚÑ][a-záéíóúñ]*\.?\s\d+:\d+(?:[-–]\d+(?::\d+)?)?(?:,\s?\d+(?:[-–]\d+)?)*`;
/** El título de una lectura bíblica: bajo él, «**13** texto» es un versículo. */
const ES_LECTURA = /^(lectura|texto|pasaje|reading|scripture)/i;
const SOLO_REFERENCIA = new RegExp(`^\\s*${REFERENCIA}\\s*$`);
const REFERENCIA_ENTRE_PARENTESIS = new RegExp(`\\(${REFERENCIA}\\)`);

/** «**13** Y todo lo que…»: el número del versículo en negrita abre el párrafo. */
function verseNumber(runs: ReadonlyArray<InlineRun>): string | null {
    const [primero, segundo] = runs;
    if (!primero?.bold || !segundo || segundo.lineBreak) return null;
    const n = primero.text.trim();
    return /^\d{1,3}$/.test(n) ? n : null;
}

const copia = (runs: ReadonlyArray<InlineRun>): PrintRun[] => runs.map(r => ({ ...r }));

/** Quita el separador del comienzo: «— texto» → «texto». */
function sinSeparadorInicial(runs: PrintRun[], separador: RegExp): PrintRun[] {
    return runs.map((r, i) => (i === 0 ? { ...r, text: r.text.replace(separador, '') } : r)).filter(r => r.lineBreak || r.text);
}

/**
 * Referencia cruzada: «"Hasta ahora…" (Jn 16:24).» → la cita en cursiva y la
 * referencia en dorado. Sólo en el primer renglón: lo que sigue a un salto es
 * una nota del pastor y queda como está.
 */
function crossReferenceItem(runs: ReadonlyArray<InlineRun>): PrintRun[] {
    const letras: Array<{ c: string; base: InlineRun; italic?: boolean; accent?: boolean }> = [];
    for (const r of runs) {
        if (r.lineBreak) letras.push({ c: '\n', base: r });
        else for (const c of r.text) letras.push({ c, base: r });
    }
    const plano = letras.map(l => l.c).join('');
    const primerRenglon = plano.split('\n')[0]!;
    // `letras` va por punto de código y los índices de una cadena por unidad
    // UTF-16: un emoji antes de la referencia los corría (revisión adversarial).
    const enLetras = (i: number) => Array.from(primerRenglon.slice(0, i)).length;
    const abre = primerRenglon.search(/["“«]/);
    const ref = primerRenglon.match(REFERENCIA_ENTRE_PARENTESIS);
    if (abre < 0 || !ref || ref.index === undefined || ref.index < abre) return copia(runs);
    const cierra = Math.max(...['"', '”', '»'].map(q => primerRenglon.lastIndexOf(q, ref.index)));
    for (let i = enLetras(abre); i <= enLetras(cierra); i++) letras[i]!.italic = true;
    for (let i = enLetras(ref.index); i < enLetras(ref.index + ref[0].length); i++) letras[i]!.accent = true;

    const out: PrintRun[] = [];
    for (const l of letras) {
        if (l.c === '\n') { out.push({ text: '', lineBreak: true }); continue; }
        const run: PrintRun = { ...l.base, text: l.c, italic: l.italic || l.base.italic };
        if (l.accent) { run.accent = true; run.bold = true; }
        const prev = out[out.length - 1];
        const igual = prev && !prev.lineBreak && !!prev.bold === !!run.bold && !!prev.italic === !!run.italic
            && !!prev.accent === !!run.accent && !!prev.underline === !!run.underline;
        if (igual) prev.text += l.c;
        else out.push(run);
    }
    return out;
}

/**
 * Comillas y apóstrofos tipográficos: «"yo lo haré"» → «“yo lo haré”». El
 * Word de los trabajos ya lo hace (el profesor marcó el apóstrofo recto como
 * «de programación»). Abre al comienzo o tras espacio, paréntesis, raya,
 * comilla, «¡» o «¿»; lo demás cierra. Pegada a una letra hebrea es un
 * gershayim o un geresh (תנ"ך): no se toca.
 */
export function printQuotes(runs: ReadonlyArray<PrintRun>): PrintRun[] {
    let previo = '';
    return runs.map(r => {
        if (r.lineBreak) { previo = ''; return { ...r }; }
        let text = '';
        for (const c of r.text) {
            const abre = previo === '' || /[\s([{«“‘—–¡¿-]/.test(previo);
            const hebreo = /[\u05D0-\u05EA]/.test(previo);
            text += hebreo ? c : c === '"' ? (abre ? '“' : '”') : c === "'" ? (abre ? '‘' : '’') : c;
            previo = c;
        }
        return { ...r, text };
    });
}

function conComillas(b: SermonPrintBlock): SermonPrintBlock {
    switch (b.kind) {
        case 'paragraph': case 'highlight': case 'passage': return { ...b, runs: printQuotes(b.runs) };
        case 'verses': return { ...b, verses: b.verses.map(v => ({ ...v, runs: printQuotes(v.runs) })) };
        case 'excerpt': return { ...b, paragraphs: b.paragraphs.map(printQuotes), attribution: b.attribution && printQuotes(b.attribution) };
        case 'list': return { ...b, items: b.items.map(printQuotes) };
        case 'heading': return { ...b, runs: printQuotes(b.runs) };
    }
}

/** Los bloques del texto del sermón, ya clasificados para imprimir. */
export function sermonPrintBlocks(markdown: string): SermonPrintBlock[] {
    const out: SermonPrintBlock[] = [];
    let seccion = '';
    for (const b of parseSermonDocument(markdown)) {
        switch (b.kind) {
            case 'heading':
                seccion = runsText(b.runs).trim();
                out.push({ kind: 'heading', level: b.level, text: seccion, runs: copia(b.runs) });
                break;
            case 'paragraph': {
                // Sólo bajo una lectura: fuera de ella, «**1** Primero, la
                // oración…» es un punto numerado, no un versículo.
                const n = ES_LECTURA.test(seccion) ? verseNumber(b.runs) : null;
                if (!n) { out.push({ kind: 'paragraph', runs: copia(b.runs) }); break; }
                const verso = { number: n, runs: sinSeparadorInicial(copia(b.runs.slice(1)), /^\s+/) };
                const prev = out[out.length - 1];
                if (prev?.kind === 'verses') prev.verses.push(verso);
                else out.push({ kind: 'verses', verses: [verso] });
                break;
            }
            case 'quote': {
                const [primero] = b.paragraphs;
                const ultimo = b.paragraphs[b.paragraphs.length - 1]!;
                const cabeza = primero?.[0];
                if (cabeza?.bold && SOLO_REFERENCIA.test(cabeza.text)) {
                    // `> **Jonás 4:6**<br/>6 Y preparó…`: el salto después de la
                    // referencia no es un renglón en blanco.
                    const cuerpo = copia(primero!.slice(1));
                    while (cuerpo[0]?.lineBreak || cuerpo[0]?.text.trim() === '') cuerpo.shift();
                    const resto = [
                        ...sinSeparadorInicial(cuerpo, /^\s*[—–-]\s*/),
                        ...b.paragraphs.slice(1).flatMap(p => [{ text: '', lineBreak: true }, ...copia(p)]),
                    ];
                    out.push({ kind: 'passage', reference: cabeza.text.trim(), runs: resto });
                } else if (b.paragraphs.length > 1 && /^\s*[«"“]/.test(runsText(primero!)) && /^\s*—/.test(runsText(ultimo))) {
                    // La forma de las citas ancladas: «extracto» + «— Autor, Título [id]».
                    // Un diálogo con raya no abre con comillas.
                    const atribucion = copia(ultimo);
                    const final = atribucion[atribucion.length - 1];
                    // El `[S1]` es del sistema de citas, no del lector; «[p. 45]» sí es del texto.
                    if (final && !final.lineBreak) final.text = final.text.replace(/\s*\[[A-Za-z0-9_-]+\]\s*$/, '');
                    out.push({ kind: 'excerpt', paragraphs: b.paragraphs.slice(0, -1).map(copia), attribution: atribucion.filter(r => r.lineBreak || r.text) });
                } else {
                    out.push({ kind: 'highlight', runs: b.paragraphs.flatMap((p, i) => (i ? [{ text: '', lineBreak: true }, ...copia(p)] : copia(p))) });
                }
                break;
            }
            case 'list': {
                const style: SermonPrintListStyle = /referencias cruzadas|cross.references/i.test(seccion)
                    ? 'crossReferences'
                    : /^(fuentes consultadas|bibliograf|sources)/i.test(seccion) ? 'sources' : 'plain';
                out.push({
                    kind: 'list', ordered: b.ordered, start: b.start, style,
                    items: b.items.map(it => (style === 'crossReferences' ? crossReferenceItem(it) : copia(it))),
                });
                break;
            }
        }
    }
    return out.map(conComillas);
}

/**
 * El pasaje de la portada: el del sermón; si no lo tiene (un sermón escrito a
 * mano), el de su primera lectura («Lectura del pasaje: Juan 14:1-14»).
 */
export function sermonCoverPassage(references: ReadonlyArray<string> | undefined, blocks: ReadonlyArray<SermonPrintBlock>): string | null {
    const propias = (references ?? []).map(r => r.trim()).filter(Boolean).join('; ');
    if (propias) return rangosConRaya(propias);
    for (const b of blocks) {
        if (b.kind !== 'heading' || !/^lectura/i.test(b.text)) continue;
        const m = b.text.match(/:\s*(.+)$/);
        if (m && new RegExp(REFERENCIA).test(m[1]!)) return rangosConRaya(m[1]!.trim());
    }
    return null;
}

/** La fecha de la portada: la de predicación; si no hay, la de creación. */
function fechaDe(sermon: Pick<Sermon, 'scheduledDate' | 'createdAt'>): string | null {
    const dia = sermon.scheduledDate ?? sermon.createdAt;
    if (!dia) return null;
    const fecha = new Date(dia);
    return Number.isNaN(fecha.getTime()) ? null : fecha.toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' });
}

/**
 * Las fuentes del sistema de citas (no las que el pastor escribió en el texto)
 * y sus atribuciones, como secciones del documento.
 */
function aparato(sermon: Pick<Sermon, 'citationManifest' | 'bibliography'>): SermonPrintBlock[] {
    const out: SermonPrintBlock[] = [];
    const fuentes = sermonBibliographyEntries(sermon.citationManifest, sermon.bibliography);
    if (fuentes.length > 0) {
        out.push({ kind: 'heading', level: 1, text: 'Fuentes consultadas', runs: [{ text: 'Fuentes consultadas' }] });
        out.push({
            kind: 'list', ordered: true, start: 1, style: 'sources',
            items: fuentes.map(f => {
                const autor = f.author?.trim() ? `, ${f.author}` : '';
                const pagina = f.page?.trim() ? `, p. ${f.page}` : '';
                const item: PrintRun[] = [{ text: f.title, italic: true }, { text: `${autor}${pagina}.` }];
                if (f.usedFor) item.push({ text: '', lineBreak: true }, { text: f.usedFor, muted: true });
                return item;
            }),
        });
    }
    const atribuciones = aggregateRequiredAttributions(sermon.citationManifest);
    if (atribuciones.length > 0) {
        out.push({ kind: 'heading', level: 1, text: 'Atribuciones', runs: [{ text: 'Atribuciones' }] });
        out.push({
            kind: 'list', ordered: false, start: 1, style: 'attributions',
            items: atribuciones.map(a => [{ text: a.title, bold: true }, ...a.lines.flatMap(l => [{ text: '', lineBreak: true }, { text: l, muted: true }])]),
        });
    }
    return out;
}

/** El documento entero: portada y bloques, igual para el Word y el PDF. */
export function sermonPrintDocument(
    sermon: Pick<Sermon, 'title' | 'content' | 'bibleReferences' | 'scheduledDate' | 'createdAt' | 'citationManifest' | 'bibliography'>,
    options: SermonPrintOptions = {},
): SermonPrintDocument {
    const blocks = [...sermonPrintBlocks(sermon.content ?? ''), ...aparato(sermon)];
    const serie = options.series?.trim();
    return {
        cover: {
            label: serie ? `Serie · ${serie}` : 'Sermón',
            title: runsText(printQuotes([{ text: sermon.title }])),
            passage: sermonCoverPassage(sermon.bibleReferences, blocks),
            author: options.author?.trim() || null,
            date: fechaDe(sermon),
        },
        blocks,
    };
}

// ── Paginación ──────────────────────────────────────────────────────────

/**
 * Las unidades que se paginan: una sección principal (título de nivel 1) o
 * una subsección (un título con lo que le sigue hasta el próximo título).
 * `end` es exclusivo.
 */
export interface SermonPrintUnit { start: number; end: number; main: boolean }

export function sermonPrintUnits(blocks: ReadonlyArray<SermonPrintBlock>): SermonPrintUnit[] {
    const out: SermonPrintUnit[] = [];
    blocks.forEach((b, i) => {
        if (b.kind === 'heading' && b.level === 1) {
            out.push({ start: i, end: i + 1, main: true });
            // Lo que sigue a un título principal sin subtítulo es su propia unidad.
            out.push({ start: i + 1, end: i + 1, main: false });
        } else if (b.kind === 'heading' || out.length === 0) {
            out.push({ start: i, end: i + 1, main: false });
        } else {
            out[out.length - 1]!.end = i + 1;
        }
    });
    return out.filter(u => u.end > u.start);
}

/** «Esa misma noche Jesús repitió la promesa…:» va con lo que anuncia. */
export function announcesNext(block: SermonPrintBlock): boolean {
    return block.kind === 'paragraph' && /:\s*$/.test(runsText(block.runs));
}

/** Renglones de 14 pt que caben en una carta con márgenes de 1" (9" ÷ 14 pt × 1,35). */
export const SERMON_PRINT_LINES_PER_PAGE = 34;

function renglones(runs: ReadonlyArray<InlineRun>, porLinea: number): number {
    let n = 0;
    let actual = 0;
    for (const r of runs) {
        if (r.lineBreak) { n += Math.max(1, Math.ceil(actual / porLinea)); actual = 0; } else actual += r.text.length;
    }
    return n + Math.max(1, Math.ceil(actual / porLinea));
}

/**
 * Cuántos renglones de cuerpo ocupa un bloque, estimado por letras (~72 por
 * renglón a 14 pt con márgenes laterales de 1,25"). Lo usa el Word, que no se
 * puede medir antes de abrirlo; el PDF mide de verdad.
 */
export function estimatedPrintLines(block: SermonPrintBlock): number {
    switch (block.kind) {
        case 'heading': return block.level === 1 ? 3 : 2.2;
        case 'paragraph': return renglones(block.runs, 72) + 0.55;
        case 'verses': return block.verses.reduce((n, v) => n + renglones(v.runs, 62) + 0.3, 0.6);
        case 'passage': return renglones(block.runs, 62) + 2;
        case 'highlight': return renglones(block.runs, 48) + 3;
        case 'excerpt': return block.paragraphs.reduce((n, p) => n + renglones(p, 66), 1.5);
        case 'list': return block.items.reduce((n, it) => n + renglones(it, 66) + 0.4, 0.3);
    }
}

export interface SermonPageStep {
    /** Este bloque abre página. */
    pageBreakBefore: boolean;
    /** Este bloque va en la misma página que el siguiente. */
    keepWithNext: boolean;
}

/**
 * Las reglas de página del sermón impreso (aprobadas en la muestra v4):
 *
 * 1. Un párrafo no se parte entre dos páginas (eso lo hace cada exportador).
 * 2. Una subsección que cabe en una página va entera: si no cabe en lo que
 *    queda, pasa completa a la siguiente.
 * 3. En una subsección más larga que una página, el salto cae entre bloques;
 *    el título va con su primer bloque, y lo que anuncia «…:» con lo que sigue.
 * 4. Una sección principal abre página sólo si la actual ya está ocupada en
 *    más de la mitad. Si no, la subsección que pasó entera por la regla 2
 *    quedaba sola en su hoja (la Proposición homilética de la muestra v3).
 *
 * El PDF aplica estas reglas midiendo; el Word, con este plan estimado.
 */
export function sermonPagePlan(
    blocks: ReadonlyArray<SermonPrintBlock>,
    lineas: (b: SermonPrintBlock) => number = estimatedPrintLines,
    porPagina = SERMON_PRINT_LINES_PER_PAGE,
): SermonPageStep[] {
    const plan = blocks.map(() => ({ pageBreakBefore: false, keepWithNext: false }));
    let usadas = 0;
    const avanzar = (n: number) => { usadas = (usadas + n) % porPagina; };
    const unidades = sermonPrintUnits(blocks);
    unidades.forEach((u, k) => {
        if (u.main) {
            plan[u.start]!.keepWithNext = true;
            const titulo = lineas(blocks[u.start]!);
            // El título no queda solo al pie: necesita lugar para lo que va con él.
            const conElTitulo = titulo + mitadDeArriba(blocks, unidades[k + 1], lineas, porPagina);
            if (usadas > 0 && (porPagina - usadas < porPagina / 2 || conElTitulo > porPagina - usadas)) {
                plan[u.start]!.pageBreakBefore = true;
                usadas = 0;
            }
            avanzar(titulo);
            return;
        }
        const alto = blocks.slice(u.start, u.end).reduce((n, b) => n + lineas(b), 0);
        if (alto <= porPagina) {
            for (let i = u.start; i < u.end - 1; i++) plan[i]!.keepWithNext = true;
            if (alto > porPagina - usadas) usadas = 0;
            avanzar(alto);
            return;
        }
        for (let i = u.start; i < u.end; i++) {
            let j = i;
            while (j + 1 < u.end && (blocks[j]!.kind === 'heading' || announcesNext(blocks[j]!))) {
                plan[j]!.keepWithNext = true;
                j++;
            }
            const grupo = blocks.slice(i, j + 1).reduce((n, b) => n + lineas(b), 0);
            if (grupo <= porPagina && grupo > porPagina - usadas) usadas = 0;
            avanzar(grupo);
            i = j;
        }
    });
    return plan;
}

/**
 * Lo que tiene que caber junto con un título principal: la unidad que sigue
 * si cabe en una página (va entera), o si no su primer grupo (el título de la
 * subsección con su primer bloque).
 */
function mitadDeArriba(
    blocks: ReadonlyArray<SermonPrintBlock>,
    siguiente: SermonPrintUnit | undefined,
    lineas: (b: SermonPrintBlock) => number,
    porPagina: number,
): number {
    if (!siguiente || siguiente.main) return 0;
    const propios = blocks.slice(siguiente.start, siguiente.end);
    const entera = propios.reduce((n, b) => n + lineas(b), 0);
    if (entera <= porPagina) return entera;
    let j = 0;
    while (j + 1 < propios.length && (propios[j]!.kind === 'heading' || announcesNext(propios[j]!))) j++;
    return propios.slice(0, j + 1).reduce((n, b) => n + lineas(b), 0);
}
