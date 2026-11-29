import { jsPDF } from 'jspdf';
import anclas from './hebrewMarkAnchors.json';
import {
    IExportService,
    SERMON_PRINT_COLORS,
    SermonEntity,
    announcesNext,
    sermonFileName,
    sermonPrintDocument,
    sermonPrintUnits,
    type PrintRun,
    type SermonPrintBlock,
    type SermonPrintCover,
    type SermonPrintOptions,
} from '@dosfilos/domain';

/**
 * El sermón en PDF, con fuentes incrustadas.
 *
 * Diseño aprobado por el fundador el 2026-11-29 (muestra v4): el de los
 * trabajos exegéticos —Times New Roman, carta, portada en hoja propia— con
 * los títulos en el dorado del logo. Times New Roman no se puede incrustar
 * (su licencia no lo permite): va Tinos (Apache 2.0), con las mismas medidas
 * letra por letra, recortada a latín, griego y puntuación. El hebreo va en
 * Noto Serif Hebrew. El modelo (qué es cada bloque) es el del dominio
 * (`sermonPrintDocument`), el mismo que dibuja el Word.
 *
 * El PDF pagina midiendo: cada unidad se dibuja «en seco» antes, y las reglas
 * de página son las de `sermonPagePlan` (dominio) con el alto real.
 *
 * jsPDF no ordena de derecha a izquierda ni aplica el posicionamiento de
 * marcas: el hebreo se invierte aquí por grupos (letra + sus vocales) y cada
 * vocal va en el ancla de su letra (`hebrewMarkAnchors.json`). La puntuación
 * pegada a una palabra hebrea va con la fuente latina, en su lugar.
 */

const ANCLAS = anclas as unknown as {
    upm: number;
    marks: Record<string, Array<[number, number, number, number]>>;
    bases: Record<string, Record<string, Record<string, [number, number]>>>;
};

/** Las cinco fuentes, en base64. Inyectable: el navegador las pide, la prueba las lee del disco. */
export type PdfFontLoader = (file: string) => Promise<string>;

const FUENTES = {
    normal: 'Tinos-Regular.ttf',
    bold: 'Tinos-Bold.ttf',
    italic: 'Tinos-Italic.ttf',
    bolditalic: 'Tinos-BoldItalic.ttf',
    hebreo: 'NotoSerifHebrew-Regular.ttf',
} as const;
const SERIF = 'Tinos';

/** Las pide al sitio la primera vez que se exporta; quedan en memoria. */
const cache = new Map<string, Promise<string>>();
export const fetchPdfFont: PdfFontLoader = file => {
    const hit = cache.get(file);
    if (hit) return hit;
    const p = fetch(`/fonts/pdf/${file}`)
        .then(r => {
            // Una fuente que no existe no da 404: Hosting reescribe a
            // index.html con 200, y jsPDF fallaba después con un error oscuro.
            if (!r.ok || (r.headers.get('content-type') ?? '').includes('text/html')) {
                throw new Error(`No se pudo cargar la fuente ${file}`);
            }
            return r.arrayBuffer();
        })
        .then(buf => {
            let bin = '';
            const bytes = new Uint8Array(buf);
            for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
            return btoa(bin);
        });
    cache.set(file, p);
    p.catch(() => cache.delete(file));
    return p;
};

const HEBREO = /[֐-׿יִ-ﭏ]/;
/** Sólo signos que se combinan con su letra: maqaf, paseq y sof pasuq son letras de pleno derecho. */
const MARCAS = '\\u0591-\\u05BD\\u05BF\\u05C1\\u05C2\\u05C4\\u05C5\\u05C7';
const MARCA = new RegExp(`[${MARCAS}]`);
/** Una letra con sus vocales y acentos: la unidad que se invierte y se dibuja. */
const GRUPO = new RegExp(`[^${MARCAS}][${MARCAS}]*`, 'g');

/** El hebreo en orden visual: grupos (letra + marcas) al revés. */
export function visualHebrew(word: string): string {
    const grupos: string[] = [];
    for (const ch of word) {
        if (MARCA.test(ch) && grupos.length > 0) grupos[grupos.length - 1] += ch;
        else grupos.push(ch);
    }
    return grupos.reverse().join('');
}

type RGB = [number, number, number];
const rgb = (hex: string): RGB => [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
const ORO_TEXTO = rgb(SERMON_PRINT_COLORS.accentText);
const ORO = rgb(SERMON_PRINT_COLORS.accentRule);
const GRIS = rgb(SERMON_PRINT_COLORS.muted);
const TINTA = rgb(SERMON_PRINT_COLORS.ink);

interface Pieza {
    text: string; font: 'serif' | 'hebreo'; bold: boolean; italic: boolean; hebreo: boolean; espacio: boolean;
    /** Sigue pegada a la próxima pieza (misma palabra): no se corta la línea entre ellas. */
    pegado?: boolean;
    /** Un salto de línea que puso el pastor: corta la línea acá. */
    salto?: boolean;
    /** Subrayado del editor (`INLINE_FORMAT_RULE`): jsPDF no lo tiene, se dibuja. */
    underline?: boolean;
    color?: RGB;
    /** Más chica y en alto: el número de un versículo. */
    alto?: boolean;
}

/**
 * Signos que la fuente latina no tiene, por uno que sí: sin esto salían huecos.
 * Lo demás que no esté en la fuente sale en blanco (emoji).
 */
const SUSTITUTOS: Record<string, string> = { '→': '›', '←': '‹', '⇒': '›', '≈': '~', '≥': '>=', '≤': '<=', '✓': '•', '✔': '•' };
function sinGlifo(t: string): string {
    return t.replace(/[→←⇒≈≥≤✓✔]/g, c => SUSTITUTOS[c] ?? c);
}

/** Palabras y espacios con su fuente, en orden lógico. */
function piezasDe(runs: ReadonlyArray<PrintRun>): Pieza[] {
    const out: Pieza[] = [];
    for (const r of runs) {
        // El salto que puso el pastor dentro del párrafo (LINE_BREAK_RULE).
        if (r.lineBreak) {
            out.push({ text: '', font: 'serif', bold: false, italic: false, hebreo: false, espacio: false, salto: true });
            continue;
        }
        const color = r.accent ? ORO_TEXTO : r.muted ? GRIS : undefined;
        for (const parte of r.text.split(/(\s+)/)) {
            if (!parte) continue;
            if (/^\s+$/.test(parte)) {
                out.push({ text: ' ', font: 'serif', bold: !!r.bold, italic: !!r.italic, hebreo: false, espacio: true, underline: !!r.underline });
                continue;
            }
            // Dentro de una palabra, el hebreo y lo demás van por separado: la
            // fuente hebrea no tiene paréntesis, comillas, comas ni dígitos.
            for (const trozo of parte.split(/([֐-׿יִ-ﭏ]+)/)) {
                if (!trozo) continue;
                const hebreo = HEBREO.test(trozo);
                out.push({
                    text: hebreo ? trozo : sinGlifo(trozo), font: hebreo ? 'hebreo' : 'serif', bold: !!r.bold, italic: !!r.italic,
                    hebreo, espacio: false, pegado: true, underline: !!r.underline, color, alto: r.superscript,
                });
            }
            out[out.length - 1]!.pegado = false;
        }
    }
    return out;
}

/** Una línea en orden visual: los tramos hebreos seguidos van de derecha a izquierda. */
function ordenVisual(linea: Pieza[]): Pieza[] {
    const out: Pieza[] = [];
    let i = 0;
    while (i < linea.length) {
        if (!linea[i]!.hebreo) { out.push(linea[i]!); i++; continue; }
        let j = i;
        while (j + 1 < linea.length && (linea[j + 1]!.hebreo || (linea[j + 1]!.espacio && linea[j + 2]?.hebreo))) j++;
        out.push(...linea.slice(i, j + 1).reverse().map(p => (p.hebreo ? { ...p, text: visualHebrew(p.text) } : p)));
        i = j + 1;
    }
    return out;
}

export class PdfExportService implements IExportService {
    constructor(
        private loadFont: PdfFontLoader = fetchPdfFont,
        /** Inyectable para que una prueba observe lo que se dibuja. */
        private crearDoc: () => jsPDF = () => new jsPDF({ unit: 'mm', format: 'letter' }),
    ) { }

    /** Arma el PDF sin descargarlo (lo usan las pruebas). */
    async buildSermonPdf(sermon: SermonEntity, opciones: SermonPrintOptions = {}): Promise<jsPDF> {
        const doc = this.crearDoc();
        for (const [estilo, file] of Object.entries(FUENTES)) {
            doc.addFileToVFS(file, await this.loadFont(file));
            if (estilo === 'hebreo') doc.addFont(file, 'NotoHebrew', 'normal', 'Identity-H');
            else doc.addFont(file, SERIF, estilo, 'Identity-H');
        }
        doc.setProperties({ title: sermon.title, author: opciones.author ?? '', creator: 'Preach' });
        new Dibujo(doc).sermon(sermonPrintDocument(sermon, opciones));
        return doc;
    }

    async exportSermonToPdf(sermon: SermonEntity, opciones: SermonPrintOptions = {}): Promise<void> {
        const doc = await this.buildSermonPdf(sermon, opciones);
        doc.save(sermonFileName(sermon.title, 'pdf'));
    }
}

const PT = 0.3528; // mm por punto
/**
 * Dónde va una marca respecto del origen de su letra, en unidades de la
 * fuente: la primera tabla de anclas que tenga a las dos. `null` si la fuente
 * no la ubica sobre esa letra (no se dibuja: una vocal flotando en otro lado
 * es peor que la letra sola).
 */
export function desplazamientoDeMarca(letra: string, marca: string): { dx: number; dy: number } | null {
    const base = ANCLAS.bases[letra];
    for (const [lookup, clase, mx, my] of ANCLAS.marks[marca] ?? []) {
        const a = base?.[String(lookup)]?.[String(clase)];
        if (a) return { dx: a[0] - mx, dy: a[1] - my };
    }
    return null;
}
/** Noto Hebrew se ve más grande que Tinos al mismo cuerpo. */
const HEBREO_CUERPO = 0.88;
/** Cuerpo de 14 pt a 1,35 con márgenes laterales de 1,25": ~75 letras por renglón (medido en la muestra v4). */
const CUERPO = 14;
const INTERLINEA = 1.35;
/** Sangría de los versículos y los extractos: 0,5". */
const BLOQUE = 12.7;

interface OpcionesParrafo {
    size: number;
    color?: RGB;
    izq?: number;
    der?: number;
    despues?: number;
    interlinea?: number;
    forzar?: { bold?: boolean; italic?: boolean };
    /** Viñeta o número, alineado a la derecha en la sangría. */
    marca?: string;
    colorMarca?: RGB;
    marcaNegrita?: boolean;
    /** La barra dorada de un pasaje, a la izquierda de cada renglón. */
    barra?: boolean;
    /** La barra sigue por el espacio de después (entre versículos). */
    barraSigue?: boolean;
    centrar?: boolean;
    derecha?: boolean;
    /** Espacio entre letras, en mm: las versalitas lo piden. */
    espaciado?: number;
}

/** Un bloque con lo que va pegado a él: el título con su primer bloque, lo que anuncia «…:» con lo que sigue. */
function grupoDesde(bloques: ReadonlyArray<SermonPrintBlock>, i: number): SermonPrintBlock[] {
    let j = i;
    while (j + 1 < bloques.length && (bloques[j]!.kind === 'heading' || announcesNext(bloques[j]!))) j++;
    return bloques.slice(i, j + 1);
}

class Dibujo {
    private y: number;
    /** En seco: avanza `y` sin dibujar ni saltar de página. Sirve para medir. */
    private seco = false;
    /** El espacio después del último párrafo: al pie de una página no ocupa nada. */
    private cola = 0;
    private readonly ancho: number;
    private readonly alto: number;
    private readonly m = { izq: 31.75, der: 31.75, sup: 25.4, inf: 25.4 };

    constructor(private doc: jsPDF) {
        this.ancho = doc.internal.pageSize.getWidth();
        this.alto = doc.internal.pageSize.getHeight();
        this.y = this.m.sup;
    }

    private get util() { return this.ancho - this.m.izq - this.m.der; }
    private get arriba() { return this.y <= this.m.sup + 0.5; }
    private get resta() { return this.alto - this.m.inf - this.y; }
    private get pagina() { return this.alto - this.m.sup - this.m.inf; }

    private nuevaPagina() {
        this.doc.addPage();
        this.y = this.m.sup;
    }

    private fuente(p: Pick<Pieza, 'font' | 'bold' | 'italic'>, size: number) {
        if (p.font === 'hebreo') {
            this.doc.setFont('NotoHebrew', 'normal');
            this.doc.setFontSize(size * HEBREO_CUERPO);
            return;
        }
        this.doc.setFont(SERIF, p.bold && p.italic ? 'bolditalic' : p.bold ? 'bold' : p.italic ? 'italic' : 'normal');
        this.doc.setFontSize(size);
    }

    private cuerpoDe(p: Pieza, size: number) { return p.alto ? size * 0.62 : size; }

    private ancho_(p: Pieza, size: number, espaciado = 0) {
        this.fuente(p, this.cuerpoDe(p, size));
        if (p.font === 'hebreo') return this.doc.getTextWidth(visualHebrew(p.text));
        return this.doc.getTextWidth(p.text) + espaciado * Array.from(p.text).length;
    }

    private salto(necesita: number) {
        if (this.seco) return;
        if (this.y + necesita > this.alto - this.m.inf) this.nuevaPagina();
    }

    /** Las líneas de un párrafo: se corta entre palabras; una palabra más ancha que la línea, por letras. */
    private lineasDe(piezas: Pieza[], util: number, size: number, esp: number): Pieza[][] {
        const palabras: Pieza[][] = [];
        let abierta: Pieza[] = [];
        for (const p of piezas) {
            if (p.espacio || p.salto) { if (abierta.length) palabras.push(abierta); abierta = []; palabras.push([p]); continue; }
            abierta.push(p);
            if (!p.pegado) { palabras.push(abierta); abierta = []; }
        }
        if (abierta.length) palabras.push(abierta);

        const lineas: Pieza[][] = [[]];
        let usado = 0;
        const actual = () => lineas[lineas.length - 1]!;
        const cortar = () => {
            while (actual().length && actual()[actual().length - 1]!.espacio) actual().pop();
            lineas.push([]);
            usado = 0;
        };
        for (const palabra of palabras) {
            if (palabra[0]!.salto) { cortar(); continue; }
            if (palabra.length === 1 && palabra[0]!.espacio) {
                if (actual().length > 0) { actual().push(palabra[0]!); usado += this.ancho_(palabra[0]!, size, esp); }
                continue;
            }
            const w = palabra.reduce((n, p) => n + this.ancho_(p, size, esp), 0);
            if (usado + w > util && actual().length > 0) cortar();
            if (w <= util) { actual().push(...palabra); usado += w; continue; }
            for (const p of palabra) {
                for (const letra of p.hebreo ? [p.text] : Array.from(p.text)) {
                    const trozo = { ...p, text: letra };
                    const wl = this.ancho_(trozo, size, esp);
                    if (usado + wl > util && actual().length > 0) cortar();
                    actual().push(trozo);
                    usado += wl;
                }
            }
        }
        if (lineas.length > 1 && actual().length === 0) lineas.pop();
        return lineas;
    }

    private barra(x: number, desde: number, hasta: number) {
        this.doc.setDrawColor(...ORO);
        this.doc.setLineWidth(0.8);
        this.doc.line(x, desde, x, hasta);
    }

    /** Un párrafo con estilos mezclados, palabra por palabra. */
    private parrafo(runs: ReadonlyArray<PrintRun>, o: OpcionesParrafo) {
        const izq = this.m.izq + (o.izq ?? 0);
        const util = this.util - (o.izq ?? 0) - (o.der ?? 0);
        const alto = o.size * PT * (o.interlinea ?? INTERLINEA);
        const esp = o.espaciado ?? 0;
        const piezas = piezasDe(runs).map(p => ({ ...p, bold: p.bold || !!o.forzar?.bold, italic: p.italic || !!o.forzar?.italic }));
        const lineas = this.lineasDe(piezas, util, o.size, esp);
        this.cola = o.despues ?? 0;
        if (this.seco) { this.y += lineas.length * alto + this.cola; return; }

        // Un párrafo más alto que lo que queda (sólo pasa si es más largo que
        // una página): ni una línea sola al pie ni una sola arriba.
        const caben = Math.floor(this.resta / alto);
        if (lineas.length >= 2 && caben === 1) this.nuevaPagina();
        const cortarAntesDe = lineas.length >= 3 && caben === lineas.length - 1 ? lineas.length - 2 : -1;
        const xBarra = izq - 4;
        lineas.forEach((linea, n) => {
            if (n === cortarAntesDe) this.nuevaPagina();
            this.salto(alto);
            const base = this.y + o.size * PT;
            if (n === 0 && o.marca) {
                this.fuente({ font: 'serif', bold: !!o.marcaNegrita, italic: false }, o.size);
                this.doc.setTextColor(...(o.colorMarca ?? o.color ?? TINTA));
                this.doc.text(o.marca, izq - 1.8, base, { align: 'right' });
            }
            // La barra, línea por línea: un pasaje que cruza de página la conserva en las dos.
            if (o.barra) this.barra(xBarra, this.y + 0.4, this.y + alto + 0.4);
            const visual = ordenVisual(linea);
            let x = izq;
            if (o.centrar || o.derecha) {
                const w = visual.reduce((t, p) => t + this.ancho_(p, o.size, esp), 0);
                x = izq + Math.max(0, o.centrar ? (util - w) / 2 : util - w);
            }
            for (const p of visual) {
                this.fuente(p, this.cuerpoDe(p, o.size));
                this.doc.setTextColor(...(p.color ?? o.color ?? TINTA));
                const desde = x;
                const b = p.alto ? base - o.size * PT * 0.33 : base;
                if (p.hebreo) x = this.hebreo(p.text, x, b);
                else {
                    this.doc.text(p.text, x, b, esp ? { charSpace: esp } : undefined);
                    x += this.doc.getTextWidth(p.text) + esp * Array.from(p.text).length;
                }
                // El subrayado, del color del texto, bajo la línea de base.
                if (p.underline && x > desde) {
                    const bajo = base + o.size * PT * 0.14;
                    this.doc.setDrawColor(...(p.color ?? o.color ?? TINTA));
                    this.doc.setLineWidth(o.size * PT * 0.055);
                    this.doc.line(desde, bajo, x, bajo);
                }
            }
            this.y += alto;
        });
        if (o.barra && o.barraSigue && o.despues) this.barra(xBarra, this.y + 0.4, this.y + o.despues + 0.4);
        this.y += o.despues ?? 0;
    }

    /**
     * Una palabra hebrea ya en orden visual, letra por letra. jsPDF no aplica
     * el posicionamiento de marcas (GPOS) y cada vocal caía sobre la letra
     * vecina: cada marca va en «ancla de la letra − ancla de la marca».
     */
    private hebreo(texto: string, x: number, base: number): number {
        const escala = this.doc.getFontSize() * PT / ANCLAS.upm;
        for (const grupo of texto.match(GRUPO) ?? []) {
            const letra = grupo[0]!;
            this.doc.text(letra, x, base);
            for (const marca of grupo.slice(1)) {
                const d = desplazamientoDeMarca(letra, marca);
                if (d) this.doc.text(marca, x + d.dx * escala, base - d.dy * escala);
            }
            x += this.doc.getTextWidth(letra);
        }
        return x;
    }

    /** Filete centrado del dorado del logo. */
    private filete(y: number, ancho: number, grosor = 0.35) {
        if (this.seco) return;
        const cx = this.ancho / 2;
        this.doc.setDrawColor(...ORO);
        this.doc.setLineWidth(grosor);
        this.doc.line(cx - ancho / 2, y, cx + ancho / 2, y);
    }

    private portada(c: SermonPrintCover) {
        this.y = 72;
        this.parrafo([{ text: c.label.toLocaleUpperCase('es') }], { size: 11, color: GRIS, centrar: true, espaciado: 1, despues: 6 });
        this.parrafo([{ text: c.title }], { size: 26, color: ORO_TEXTO, forzar: { bold: true }, interlinea: 1.15, centrar: true, izq: 8, der: 8, despues: 5 });
        this.filete(this.y, 50.8, 0.5);
        this.y += 7;
        if (c.passage) this.parrafo([{ text: c.passage }], { size: 14, color: GRIS, forzar: { italic: true }, centrar: true });
        this.y = Math.max(this.y + 40, 185);
        if (c.author) this.parrafo([{ text: c.author.toLocaleUpperCase('es') }], { size: 12, espaciado: 0.6, centrar: true, despues: 1 });
        if (c.date) this.parrafo([{ text: c.date }], { size: 12, color: GRIS, forzar: { italic: true }, centrar: true });
    }

    private lista(b: Extract<SermonPrintBlock, { kind: 'list' }>) {
        const chica = b.style === 'sources' || b.style === 'attributions';
        b.items.forEach((item, i) => this.parrafo(item, {
            size: chica ? 12 : CUERPO, interlinea: chica ? 1.3 : INTERLINEA, izq: b.style === 'attributions' ? 0 : BLOQUE, despues: chica ? 2.5 : 1.8,
            ...(b.style === 'attributions' ? {} : {
                marca: b.ordered || b.style === 'sources' ? `${b.start + i}.` : '•',
                colorMarca: b.ordered || b.style === 'sources' ? ORO_TEXTO : ORO,
                marcaNegrita: true,
            }),
        }));
        this.y += 2;
        this.cola += 2;
    }

    private bloque(b: SermonPrintBlock) {
        switch (b.kind) {
            case 'heading':
                // El aire de arriba se decide DESPUÉS del salto: arriba de una página no va.
                if (b.level === 1) {
                    this.salto(16 * PT * 1.25 + 30);
                    if (!this.arriba) this.y += 7;
                    this.parrafo(b.runs, { size: 16, color: ORO_TEXTO, forzar: { bold: true }, interlinea: 1.25, centrar: true, despues: 3.5 });
                } else {
                    // 18 pt de aire arriba y 4 abajo: el subtítulo se lee pegado a lo que titula.
                    this.salto(CUERPO * PT * 1.3 + 26);
                    if (!this.arriba) this.y += 6.3;
                    this.parrafo(b.runs, { size: CUERPO, color: ORO_TEXTO, forzar: { bold: b.level === 2, italic: b.level === 3 }, interlinea: 1.25, despues: 1.4 });
                }
                break;
            case 'paragraph':
                // Sin sangría: el párrafo se separa sólo por el espacio (10 pt).
                this.parrafo(b.runs, { size: CUERPO, despues: 3.5 });
                break;
            case 'verses':
                this.y += 1.5;
                b.verses.forEach((v, i) => this.parrafo([{ text: `${v.number} `, bold: true, superscript: true, accent: true }, ...v.runs], {
                    size: CUERPO, interlinea: 1.3, izq: BLOQUE, der: BLOQUE, barra: true,
                    barraSigue: i < b.verses.length - 1, despues: i === b.verses.length - 1 ? 4.5 : 1.4,
                }));
                break;
            case 'passage':
                this.y += 1.5;
                this.parrafo([{ text: b.reference.toLocaleUpperCase('es') }], { size: 10, color: ORO_TEXTO, forzar: { bold: true }, espaciado: 0.3, izq: BLOQUE, der: BLOQUE, barra: true, barraSigue: true, interlinea: 1.4, despues: 0.6 });
                this.parrafo(b.runs, { size: CUERPO, forzar: { italic: true }, izq: BLOQUE, der: BLOQUE, barra: true, interlinea: 1.3, despues: 4.5 });
                break;
            case 'highlight':
                this.y += 5;
                this.filete(this.y, 70);
                this.y += 4;
                this.parrafo(b.runs, { size: 15, forzar: { italic: true }, centrar: true, izq: 19, der: 19, despues: 3.5 });
                this.filete(this.y + 1.5, 70);
                this.y += 7;
                this.cola = 7;
                break;
            case 'excerpt':
                for (const par of b.paragraphs) this.parrafo(par, { size: 12, color: GRIS, izq: BLOQUE, der: BLOQUE, interlinea: 1.3, despues: 1 });
                if (b.attribution) this.parrafo(b.attribution, { size: 11, color: GRIS, derecha: true, der: BLOQUE, despues: 4.5 });
                break;
            case 'list':
                this.lista(b);
                break;
        }
    }

    /** Alto de unos bloques, medido en seco a media página. */
    private medir(bloques: ReadonlyArray<SermonPrintBlock>): number {
        const y0 = this.y;
        this.seco = true;
        this.y = this.m.sup + 10;
        const desde = this.y;
        bloques.forEach(b => this.bloque(b));
        const h = this.y - desde - this.cola;
        this.seco = false;
        this.y = y0;
        return h;
    }

    /**
     * Las reglas de página de `sermonPagePlan` (dominio), con el alto medido:
     * una subsección que cabe en una página va entera; en una más larga, el
     * salto cae entre bloques (el título con su primer bloque, lo que anuncia
     * «…:» con lo que sigue); una sección principal abre página sólo si la
     * actual ya está ocupada en más de la mitad.
     */
    sermon(d: { cover: SermonPrintCover; blocks: SermonPrintBlock[] }) {
        this.portada(d.cover);
        this.nuevaPagina();
        const bs = d.blocks;
        const unidades = sermonPrintUnits(bs);
        unidades.forEach((u, k) => {
            const propios = bs.slice(u.start, u.end);
            if (u.main) {
                // Abre página si la actual está ocupada en más de la mitad, o si
                // el título no cabe con lo que va con él: no queda solo al pie.
                const conElTitulo = this.medir(propios) + this.loQueVaConElTitulo(unidades[k + 1], bs);
                if (!this.arriba && (this.resta < this.pagina / 2 || conElTitulo > this.resta)) this.nuevaPagina();
                this.bloque(propios[0]!);
                return;
            }
            const h = this.medir(propios);
            if (h <= this.pagina) {
                if (h > this.resta) this.nuevaPagina();
                propios.forEach(b => this.bloque(b));
                return;
            }
            for (let i = 0; i < propios.length;) {
                const grupo = grupoDesde(propios, i);
                const hg = this.medir(grupo);
                if (hg <= this.pagina && hg > this.resta) this.nuevaPagina();
                grupo.forEach(b => this.bloque(b));
                i += grupo.length;
            }
        });
        this.cornisasYFolios(d.cover.title, d.cover.author);
    }

    /** La subsección que sigue a un título principal, si cabe en una página; si no, su primer grupo. */
    private loQueVaConElTitulo(siguiente: { start: number; end: number; main: boolean } | undefined, bs: SermonPrintBlock[]): number {
        if (!siguiente || siguiente.main) return 0;
        const propios = bs.slice(siguiente.start, siguiente.end);
        const entera = this.medir(propios);
        return entera <= this.pagina ? entera : this.medir(grupoDesde(propios, 0));
    }

    /**
     * La portada no lleva folio ni cornisa. El cuerpo se numera desde 1, al
     * pie; desde su segunda página, cornisa con el título y el autor sobre un
     * filete dorado.
     */
    private cornisasYFolios(titulo: string, autor: string | null) {
        const total = this.doc.getNumberOfPages();
        const yCornisa = 15;
        for (let i = 2; i <= total; i++) {
            this.doc.setPage(i);
            this.fuente({ font: 'serif', bold: false, italic: false }, 10);
            this.doc.setTextColor(...GRIS);
            this.doc.text(String(i - 1), this.ancho / 2, this.alto - 12.7, { align: 'center' });
            if (i === 2) continue;

            const derecha = autor ?? '';
            this.fuente({ font: 'serif', bold: false, italic: true }, 9);
            const wDerecha = derecha ? this.doc.getTextWidth(derecha) + 6 : 0;
            if (derecha) this.doc.text(derecha, this.ancho - this.m.der, yCornisa, { align: 'right' });

            this.fuente({ font: 'serif', bold: false, italic: false }, 8);
            const esp = 0.4;
            const cabe = this.util - wDerecha;
            const anchoDe = (t: string) => this.doc.getTextWidth(t) + esp * Array.from(t).length;
            let izquierda = titulo.toLocaleUpperCase('es');
            if (anchoDe(izquierda) > cabe) {
                const palabras = izquierda.split(/\s+/);
                while (palabras.length > 1 && anchoDe(`${palabras.join(' ')} …`) > cabe) palabras.pop();
                izquierda = `${palabras.join(' ')} …`;
            }
            this.doc.text(izquierda, this.m.izq, yCornisa, { charSpace: esp });

            this.doc.setDrawColor(...ORO);
            this.doc.setLineWidth(0.25);
            this.doc.line(this.m.izq, yCornisa + 2.4, this.ancho - this.m.der, yCornisa + 2.4);
        }
    }
}
