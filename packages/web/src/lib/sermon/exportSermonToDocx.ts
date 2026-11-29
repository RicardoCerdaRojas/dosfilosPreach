import {
    AlignmentType,
    BorderStyle,
    Document,
    Footer,
    Header,
    HeadingLevel,
    LevelFormat,
    NumberFormat,
    Packer,
    PageNumber,
    Paragraph,
    SectionType,
    TabStopType,
    TextRun,
    convertInchesToTwip,
} from 'docx';
import {
    SERMON_PRINT_COLORS as COLOR,
    sermonPagePlan,
    sermonPrintDocument,
    type PrintRun,
    type Sermon,
    type SermonPageStep,
    type SermonPrintBlock,
    type SermonPrintCover,
    type SermonPrintOptions,
} from '@dosfilos/domain';

/**
 * El sermón en Word, para entregarlo o imprimirlo.
 *
 * Diseño aprobado por el fundador el 2026-11-29 (muestra v4): el de los
 * trabajos exegéticos —Times New Roman, carta, portada en hoja propia— con
 * los títulos en el dorado del logo. Párrafos sin sangría separados por
 * 10 pt, cuerpo de 14 pt a 1,35 y márgenes laterales de 1,25": ~75 letras por
 * renglón, legible desde el atril. El modelo (qué es cada bloque, dónde saltar
 * de página) es el del dominio, el mismo que dibuja el PDF.
 *
 * Word pagina al abrir el archivo: las reglas de página viajan como «conservar
 * líneas juntas», «conservar con el siguiente» y «salto de página anterior»,
 * con el plan estimado de `sermonPagePlan`.
 */
const F = 'Times New Roman';
const PULGADA = convertInchesToTwip(1);
const MEDIA = convertInchesToTwip(0.5);
const LATERAL = convertInchesToTwip(1.25);
const CARTA = { width: convertInchesToTwip(8.5), height: convertInchesToTwip(11) };
const UTIL = CARTA.width - 2 * LATERAL;
/** Cuerpo de 14 pt (docx cuenta en medios puntos) a 1,35. */
const CUERPO = 28;
const LINEA = 324;
const BARRA = { style: BorderStyle.SINGLE, size: 18, color: COLOR.accentRule, space: 10 } as const;

interface Extra { size?: number; color?: string; italics?: boolean }

const runs = (rs: ReadonlyArray<PrintRun>, extra: Extra = {}) => rs.map(r => (r.lineBreak
    // El salto que puso el pastor dentro del párrafo (LINE_BREAK_RULE).
    ? new TextRun({ text: '', break: 1 })
    : new TextRun({
        text: r.text,
        font: F,
        bold: r.bold,
        italics: r.italic || extra.italics,
        // El subrayado del editor (INLINE_FORMAT_RULE).
        ...(r.underline ? { underline: {} } : {}),
        ...(r.superscript ? { superScript: true } : {}),
        color: r.accent ? COLOR.accentText : r.muted ? COLOR.muted : extra.color ?? COLOR.ink,
        ...(extra.size ? { size: extra.size } : {}),
    })));

function portada(c: SermonPrintCover): Paragraph[] {
    const centrado = (children: TextRun[], spacing: { before?: number; after?: number }) =>
        new Paragraph({ alignment: AlignmentType.CENTER, spacing: { line: 276, ...spacing }, children });
    const p = [
        centrado([new TextRun({ text: c.label, font: F, allCaps: true, characterSpacing: 60, size: 22, color: COLOR.muted })], { before: 3200, after: 360 }),
        centrado([new TextRun({ text: c.title, font: F, bold: true, size: 52, color: COLOR.accentText })], { after: 240 }),
        // Filete de 2" en el dorado del logo.
        new Paragraph({
            indent: { left: (UTIL - 2 * PULGADA) / 2, right: (UTIL - 2 * PULGADA) / 2 },
            border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: COLOR.accentRule, space: 1 } },
            spacing: { after: 280 },
            children: [],
        }),
    ];
    if (c.passage) p.push(centrado([new TextRun({ text: c.passage, font: F, italics: true, size: 28, color: COLOR.muted })], {}));
    if (c.author) p.push(centrado([new TextRun({ text: c.author, font: F, allCaps: true, characterSpacing: 40, size: 24 })], { before: 2400, after: 80 }));
    if (c.date) p.push(centrado([new TextRun({ text: c.date, font: F, italics: true, size: 24, color: COLOR.muted })], c.author ? {} : { before: 2400 }));
    return p;
}

const HEADING = { 1: HeadingLevel.HEADING_1, 2: HeadingLevel.HEADING_2, 3: HeadingLevel.HEADING_3 } as const;

/** Los párrafos de una lista: numerada, de viñetas, de fuentes o de atribuciones. */
function lista(b: Extract<SermonPrintBlock, { kind: 'list' }>, junto: (ultimo: boolean) => object, instancia: number): Paragraph[] {
    const chica = b.style === 'sources' || b.style === 'attributions';
    const extra: Extra = chica ? { size: 24 } : {};
    return b.items.map((item, i) => {
        const comun = { ...junto(i === b.items.length - 1), spacing: { line: chica ? 276 : LINEA, after: chica ? 120 : 100 } };
        if (b.style === 'attributions') return new Paragraph({ ...comun, children: runs(item, extra) });
        if (b.ordered || b.style === 'sources') {
            return new Paragraph({
                ...comun,
                indent: { left: MEDIA, hanging: 360 },
                tabStops: [{ type: TabStopType.LEFT, position: MEDIA }],
                // Las numeradas escriben su número: una lista cortada por un párrafo sigue en el suyo (`start`).
                children: [new TextRun({ text: `${b.start + i}.\t`, font: F, bold: true, color: COLOR.accentText, ...(chica ? { size: 24 } : {}) }), ...runs(item, extra)],
            });
        }
        return new Paragraph({ ...comun, numbering: { reference: 'vinetas', level: 0, instance: instancia }, children: runs(item, extra) });
    });
}

/**
 * Los párrafos de un bloque. `junto(ultimo)`: un párrafo nunca se parte, los
 * de adentro de un bloque van juntos, y el último sigue el plan de página.
 */
function parrafos(b: SermonPrintBlock, paso: SermonPageStep, instancia: number): Paragraph[] {
    const junto = (ultimo: boolean) => ({ keepLines: true, keepNext: ultimo ? paso.keepWithNext : true });
    switch (b.kind) {
        case 'heading':
            return [new Paragraph({ heading: HEADING[b.level], pageBreakBefore: paso.pageBreakBefore, keepNext: true, keepLines: true, children: runs(b.runs, { color: COLOR.accentText }) })];
        case 'paragraph':
            return [new Paragraph({ ...junto(true), children: runs(b.runs) })];
        case 'verses':
            return b.verses.map((v, i) => new Paragraph({
                ...junto(i === b.verses.length - 1),
                indent: { left: MEDIA, right: MEDIA },
                border: { left: BARRA },
                spacing: { line: 312, before: i === 0 ? 120 : 0, after: i === b.verses.length - 1 ? 280 : 80 },
                children: [new TextRun({ text: `${v.number} `, font: F, bold: true, superScript: true, color: COLOR.accentText }), ...runs(v.runs)],
            }));
        case 'passage':
            return [
                new Paragraph({
                    ...junto(false), indent: { left: MEDIA, right: MEDIA }, border: { left: BARRA }, spacing: { before: 120, after: 40, line: 276 },
                    children: [new TextRun({ text: b.reference, font: F, bold: true, allCaps: true, characterSpacing: 20, size: 20, color: COLOR.accentText })],
                }),
                new Paragraph({ ...junto(true), indent: { left: MEDIA, right: MEDIA }, border: { left: BARRA }, spacing: { line: 312, after: 280 }, children: runs(b.runs, { italics: true }) }),
            ];
        case 'highlight':
            return [new Paragraph({
                ...junto(true),
                alignment: AlignmentType.CENTER,
                indent: { left: PULGADA, right: PULGADA },
                border: {
                    top: { style: BorderStyle.SINGLE, size: 6, color: COLOR.accentRule, space: 8 },
                    bottom: { style: BorderStyle.SINGLE, size: 6, color: COLOR.accentRule, space: 8 },
                },
                spacing: { before: 360, after: 360, line: 300 },
                children: runs(b.runs, { size: 30, italics: true }),
            })];
        case 'excerpt': {
            const out = b.paragraphs.map((par, i) => new Paragraph({
                ...junto(!b.attribution && i === b.paragraphs.length - 1),
                indent: { left: MEDIA, right: MEDIA }, spacing: { line: 276, after: 60 },
                children: runs(par, { size: 24, color: COLOR.muted }),
            }));
            if (b.attribution) out.push(new Paragraph({ ...junto(true), alignment: AlignmentType.RIGHT, indent: { right: MEDIA }, spacing: { after: 280 }, children: runs(b.attribution, { size: 22, color: COLOR.muted }) }));
            return out;
        }
        case 'list':
            return lista(b, junto, instancia);
    }
}

export async function exportSermonToDocx(sermon: Sermon, opciones: SermonPrintOptions = {}): Promise<Blob> {
    const { cover, blocks } = sermonPrintDocument(sermon, opciones);
    const plan = sermonPagePlan(blocks);
    let listas = 0;
    const cuerpo = blocks.flatMap((b, k) => parrafos(b, plan[k]!, b.kind === 'list' ? listas++ : 0));

    const vacio = () => new Paragraph({ children: [] });
    const folio = new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: F, size: 20, color: COLOR.muted })] })] });
    const cornisa = new Header({
        children: [new Paragraph({
            tabStops: [{ type: TabStopType.RIGHT, position: UTIL }],
            border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: COLOR.accentRule, space: 4 } },
            children: [
                new TextRun({ text: cover.title, font: F, allCaps: true, characterSpacing: 20, size: 16, color: COLOR.muted }),
                ...(cover.author ? [new TextRun({ text: `\t${cover.author}`, font: F, italics: true, size: 18, color: COLOR.muted })] : []),
            ],
        })],
    });
    const margen = { top: PULGADA, bottom: PULGADA, left: LATERAL, right: LATERAL, header: MEDIA, footer: MEDIA };
    const titulo = (size: number, forma: { italics?: boolean; bold?: boolean }, before: number, after: number, centrado = false) => ({
        run: { font: F, size, color: COLOR.accentText, bold: forma.bold ?? false, italics: forma.italics ?? false },
        paragraph: { spacing: { before, after, line: 276 }, ...(centrado ? { alignment: AlignmentType.CENTER } : {}) },
    });

    const doc = new Document({
        creator: cover.author || 'Preach',
        title: cover.title,
        styles: {
            default: {
                document: { run: { font: F, size: CUERPO, color: COLOR.ink }, paragraph: { spacing: { line: LINEA, after: 200 } } },
                // Los títulos con estilo de Word: el panel de navegación los lista.
                heading1: titulo(32, { bold: true }, 480, 200, true),
                heading2: titulo(CUERPO, { bold: true }, 360, 80),
                heading3: titulo(CUERPO, { italics: true }, 360, 80),
            },
        },
        numbering: {
            config: [{
                reference: 'vinetas',
                levels: [{
                    level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT,
                    style: { paragraph: { indent: { left: MEDIA, hanging: 280 } }, run: { color: COLOR.accentRule } },
                }],
            }],
        },
        sections: [
            {
                // La portada, en hoja propia: sin cornisa ni folio.
                properties: { page: { size: CARTA, margin: margen } },
                headers: { default: new Header({ children: [vacio()] }) },
                footers: { default: new Footer({ children: [vacio()] }) },
                children: portada(cover),
            },
            {
                // El cuerpo cuenta desde 1; su primera página no lleva cornisa.
                properties: { type: SectionType.NEXT_PAGE, titlePage: true, page: { size: CARTA, margin: margen, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } } },
                headers: { first: new Header({ children: [vacio()] }), default: cornisa },
                footers: { first: folio, default: folio },
                children: cuerpo,
            },
        ],
    });
    return Packer.toBlob(doc);
}
