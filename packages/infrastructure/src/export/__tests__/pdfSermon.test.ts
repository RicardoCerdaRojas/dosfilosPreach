import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SermonEntity, type SermonPrintOptions } from '@dosfilos/domain';
import { PdfExportService, desplazamientoDeMarca, fetchPdfFont, visualHebrew } from '../PdfExportService';

/**
 * El PDF del sermón (hallazgo 34 del ejercicio de Jonás): imprimía markdown
 * crudo y el hebreo como «™,¾ê°ä…». Ahora fuentes incrustadas, hebreo en orden
 * visual y cada vocal en el ancla de su letra.
 */
const FUENTES = join(__dirname, '../../../../web/public/fonts/pdf');
const cargar = async (file: string) => readFileSync(join(FUENTES, file)).toString('base64');

describe('hebreo en el PDF', () => {
    it('orden visual: las letras al revés, cada vocal con su letra', () => {
        expect(visualHebrew('וַיְמַן')).toBe('ןמַיְוַ');
    });

    it('la vocal va en el ancla de su letra, según la fuente', () => {
        // patach sobre mem: ancla de mem (329, 0) − ancla de patach (139, 0).
        expect(desplazamientoDeMarca('מ', 'ַ')).toEqual({ dx: 190, dy: 0 });
        // jolem: el glifo ya trae su altura; el ancla sólo lo corre en horizontal (dy 0).
        expect(desplazamientoDeMarca('\u05D5', '\u05B9')).toEqual({ dx: 134, dy: 0 });
        expect(desplazamientoDeMarca('a', 'ַ')).toBeNull();
    });
});

describe('PdfExportService.buildSermonPdf', () => {
    it('arma el sermón con las cinco fuentes y numera las páginas', async () => {
        const pedidas: string[] = [];
        const svc = new PdfExportService(async f => { pedidas.push(f); return cargar(f); });
        const sermon = SermonEntity.create({
            id: 's', userId: 'u', title: 'La sombra de Jonás', status: 'published',
            content: '## I. Dios prepara\n\n**וַיְמַן** — Dios *prepara* la planta.\n\n* uno\n* dos\n\n> **Jonás 4:6** — Y preparó Jehová Dios una calabacera.',
            bibleReferences: ['Jonás 4:5-11'], tags: [], createdAt: new Date(), updatedAt: new Date(),
        } as never);
        const doc = await svc.buildSermonPdf(sermon);
        expect(pedidas.sort()).toEqual(['NotoSerifHebrew-Regular.ttf', 'Tinos-Bold.ttf', 'Tinos-BoldItalic.ttf', 'Tinos-Italic.ttf', 'Tinos-Regular.ttf']);
        // La portada en su hoja y el cuerpo en otra.
        expect(doc.getNumberOfPages()).toBe(2);
        const fuentes = Object.values(doc.getFontList()).flat();
        expect(Object.keys(doc.getFontList())).toEqual(expect.arrayContaining(['Tinos', 'NotoHebrew']));
        expect(fuentes.length).toBeGreaterThan(0);
    }, 60000);
});

describe('PdfExportService — lo que se dibuja (revisión adversarial de R2)', () => {
    async function dibujado(content: string, opciones: SermonPrintOptions = {}, extra: Record<string, unknown> = {}) {
        const { jsPDF } = await import('jspdf');
        const llamadas: Array<{ text: string; x: number; y: number; font: string; page: number }> = [];
        const svc = new PdfExportService(cargar, () => {
            const doc = new jsPDF({ unit: 'mm', format: 'a4' });
            const original = doc.text.bind(doc);
            doc.text = ((t: string, x: number, y: number, ...resto: unknown[]) => {
                llamadas.push({ text: String(t), x, y, font: doc.getFont().fontName, page: doc.getCurrentPageInfo().pageNumber });
                return (original as (...a: unknown[]) => unknown)(t, x, y, ...resto);
            }) as typeof doc.text;
            return doc;
        });
        await svc.buildSermonPdf(SermonEntity.create({
            id: 's', userId: 'u', title: 'Prueba del PDF', status: 'published', content,
            bibleReferences: [], tags: [], createdAt: new Date(), updatedAt: new Date(), ...extra,
        } as never), opciones);
        return llamadas;
    }

    it('REGRESIÓN: el salto que puso el pastor corta la línea (LINE_BREAK_RULE)', async () => {
        const l = await dibujado('**A nivel institucional**\nHace muchos años.');
        const etiqueta = l.find((x) => x.text === 'institucional')!;
        const hace = l.find((x) => x.text === 'Hace')!;
        // «Hace» va en el renglón siguiente y arranca en el margen, como la etiqueta.
        expect(hace.y).toBeGreaterThan(etiqueta.y);
        expect(hace.x).toBeCloseTo(l.find((x) => x.text === 'A')!.x, 1);
    }, 60000);

    it('REGRESIÓN: el subrayado del editor se subraya; no se imprime «<u>» (INLINE_FORMAT_RULE)', async () => {
        const { jsPDF } = await import('jspdf');
        const textos: Array<{ text: string; x: number; y: number }> = [];
        const rayas: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
        const svc = new PdfExportService(cargar, () => {
            const doc = new jsPDF({ unit: 'mm', format: 'a4' });
            const text = doc.text.bind(doc);
            const line = doc.line.bind(doc);
            doc.text = ((t: string, x: number, y: number, ...resto: unknown[]) => {
                textos.push({ text: String(t), x, y });
                return (text as (...a: unknown[]) => unknown)(t, x, y, ...resto);
            }) as typeof doc.text;
            doc.line = ((x1: number, y1: number, x2: number, y2: number, ...resto: unknown[]) => {
                rayas.push({ x1, y1, x2, y2 });
                return (line as (...a: unknown[]) => unknown)(x1, y1, x2, y2, ...resto);
            }) as typeof doc.line;
            return doc;
        });
        await svc.buildSermonPdf(SermonEntity.create({
            id: 's', userId: 'u', title: 'Prueba', status: 'published',
            content: 'Antes <u>Dios es misericordia</u> después.',
            bibleReferences: [], tags: [], createdAt: new Date(), updatedAt: new Date(),
        } as never));
        expect(textos.some((t) => t.text.includes('<u>') || t.text.includes('</u>'))).toBe(false);
        const dios = textos.find((t) => t.text === 'Dios')!;
        const despues = textos.find((t) => t.text === 'después.')!;
        // Una raya horizontal bajo «Dios», y ninguna bajo «después».
        const bajo = (t: { x: number; y: number }) =>
            rayas.some((r) => r.y1 === r.y2 && r.y1 > t.y && r.y1 < t.y + 2 && r.x1 <= t.x + 0.01 && r.x2 > t.x);
        expect(bajo(dios)).toBe(true);
        expect(bajo(despues)).toBe(false);
    }, 60000);

        it('la puntuación pegada al hebreo va con la fuente latina, y el hebreo con la suya', async () => {
        const l = await dibujado('La palabra (חֶסֶד) significa.');
        expect(l.find(x => x.text === '(')?.font).toBe('Tinos');
        expect(l.find(x => x.text === ')')?.font).toBe('Tinos');
        expect(l.filter(x => x.font === 'NotoHebrew').map(x => x.text).join('')).toContain('ד');
    });

    it('el maqaf y el sof pasuq se dibujan (no son vocales)', async () => {
        const l = await dibujado('כָּל־הָעָם׃');
        const hebreo = l.filter(x => x.font === 'NotoHebrew').map(x => x.text);
        expect(hebreo).toContain('־');
        expect(hebreo).toContain('׃');
    });

    it('una palabra más ancha que la línea se parte y no se sale de la página', async () => {
        const l = await dibujado('https://' + 'x'.repeat(400) + '.com');
        const deLaUrl = l.filter(x => x.text === 'x');
        // Ninguna letra pasa el margen derecho, y la palabra ocupa varias líneas.
        expect(Math.max(...deLaUrl.map(x => x.x))).toBeLessThan(210 - 31.75);
        expect(new Set(deLaUrl.map(x => x.y)).size).toBeGreaterThan(1);
    });

    it('una numerada cortada sigue en su número; una flecha no queda en blanco', async () => {
        const l = await dibujado('1. Primero\n\nPárrafo.\n\n2. Segundo → tercero');
        expect(l.map(x => x.text)).toEqual(expect.arrayContaining(['1.', '2.', '›']));
    });

});

describe('PdfExportService — portada y cornisa (diseño para imprimir)', () => {
    async function dibujado(content: string, opciones: SermonPrintOptions = {}) {
        const { jsPDF } = await import('jspdf');
        const llamadas: Array<{ text: string; x: number; y: number; page: number }> = [];
        let doc!: InstanceType<typeof jsPDF>;
        const svc = new PdfExportService(cargar, () => {
            doc = new jsPDF({ unit: 'mm', format: 'a4' });
            const original = doc.text.bind(doc);
            doc.text = ((t: string, x: number, y: number, ...resto: unknown[]) => {
                llamadas.push({ text: String(t), x, y, page: doc.getCurrentPageInfo().pageNumber });
                return (original as (...a: unknown[]) => unknown)(t, x, y, ...resto);
            }) as typeof doc.text;
            return doc;
        });
        await svc.buildSermonPdf(SermonEntity.create({
            id: 's', userId: 'u', title: 'Compasión temporal', status: 'published', content,
            bibleReferences: ['Jonás 4:5-11'], tags: [], createdAt: new Date(2026, 9, 3), updatedAt: new Date(),
        } as never), opciones);
        return { llamadas, doc };
    }
    const largo = Array.from({ length: 40 }, (_, i) => `Párrafo ${i} con texto suficiente para llenar la línea entera de la página impresa.`).join('\n\n');

    it('la portada nombra al autor, la serie y el pasaje', async () => {
        const { llamadas, doc } = await dibujado('Texto.', { author: 'Ricardo Cerda', series: 'Jonás' });
        const textos = llamadas.filter(l => l.page === 1).map(l => l.text);
        expect(textos).toEqual(expect.arrayContaining(['RICARDO', 'CERDA', 'SERIE', 'JONÁS', 'Jonás', '4:5–11']));
        expect(doc.output()).toContain('/Author (Ricardo Cerda)');
    });

    it('sin autor la hoja no nombra a nadie (ni «Pastor»)', async () => {
        const { llamadas } = await dibujado(largo);
        expect(llamadas.some(l => /pastor/i.test(l.text))).toBe(false);
        expect(llamadas.filter(l => l.page === 1).map(l => l.text)).toContain('SERMÓN');
    });

    it('la portada no lleva cornisa ni folio; el cuerpo se numera desde 1 y la cornisa empieza en su segunda página', async () => {
        const { llamadas, doc } = await dibujado(largo, { author: 'Ricardo Cerda' });
        expect(doc.getNumberOfPages()).toBeGreaterThan(2);
        const arriba = (page: number) => llamadas.filter(l => l.page === page && l.y < 20).map(l => l.text);
        const pie = (page: number) => llamadas.filter(l => l.page === page && l.y > 280).map(l => l.text);
        expect(arriba(1)).toEqual([]);
        expect(pie(1)).toEqual([]);
        expect(arriba(2)).toEqual([]);
        expect(pie(2)).toContain('1');
        expect(arriba(3)).toEqual(expect.arrayContaining(['COMPASIÓN TEMPORAL', 'Ricardo Cerda']));
        expect(pie(3)).toContain('2');
    });
});

describe('fetchPdfFont', () => {
    afterEach(() => { vi.unstubAllGlobals(); });

    it('una fuente que no existe (Hosting devuelve index.html con 200) falla con un error claro', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })));
        await expect(fetchPdfFont('NoExiste.ttf')).rejects.toThrow('No se pudo cargar la fuente NoExiste.ttf');
    });

    it('una fuente servida como font/ttf se entrega en base64', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'font/ttf' } })));
        expect(await fetchPdfFont('Existe.ttf')).toBe('AQID');
    });
});

describe('PdfExportService — diseño aprobado (muestra v4)', () => {
    async function dibujar(content: string) {
        const { jsPDF } = await import('jspdf');
        const llamadas: Array<{ text: string; x: number; y: number; page: number; size: number }> = [];
        let doc!: InstanceType<typeof jsPDF>;
        const svc = new PdfExportService(cargar, () => {
            doc = new jsPDF({ unit: 'mm', format: 'letter' });
            const original = doc.text.bind(doc);
            doc.text = ((t: string, x: number, y: number, ...resto: unknown[]) => {
                llamadas.push({ text: String(t), x, y, page: doc.getCurrentPageInfo().pageNumber, size: doc.getFontSize() });
                return (original as (...a: unknown[]) => unknown)(t, x, y, ...resto);
            }) as typeof doc.text;
            return doc;
        });
        await svc.buildSermonPdf(SermonEntity.create({
            id: 's', userId: 'u', title: 'Todo lo que pidiereis', status: 'published', content,
            bibleReferences: [], tags: [], createdAt: new Date(2026, 10, 26), updatedAt: new Date(),
        } as never));
        return { llamadas, doc };
    }
    /** Un párrafo largo que se reconoce por su primera palabra. */
    const parrafo = (id: string, palabras = 60) => `${id} ${'palabra '.repeat(palabras).trim()}.`;
    const paginasDe = (l: Array<{ text: string; page: number }>, id: string) => {
        const i = l.findIndex(x => x.text === id);
        const fin = l.findIndex((x, k) => k > i && /^P\d+$/.test(x.text));
        return new Set(l.slice(i, fin < 0 ? undefined : fin).filter(x => x.text === 'palabra' || x.text === 'palabra.').map(x => x.page));
    };

    it('carta, y el número del versículo más chico que el texto', async () => {
        const { llamadas, doc } = await dibujar('#### Lectura: Juan 14:13\n\n**13** Y todo lo que pidiereis.');
        expect(doc.internal.pageSize.getWidth()).toBeCloseTo(215.9, 0);
        const n = llamadas.find(l => l.text === '13')!;
        const y = llamadas.find(l => l.text === 'Y')!;
        expect(n.size).toBeLessThan(y.size);
        expect(n.y).toBeLessThan(y.y);
    });

    it('ningún párrafo se parte entre dos páginas', async () => {
        const { llamadas, doc } = await dibujar(Array.from({ length: 14 }, (_, i) => parrafo(`P${i}`)).join('\n\n'));
        expect(doc.getNumberOfPages()).toBeGreaterThan(2);
        for (let i = 0; i < 14; i++) expect(paginasDe(llamadas, `P${i}`).size).toBe(1);
    });

    it('una subsección corta que no cabe pasa entera; la sección principal que sigue no la deja sola en su hoja', async () => {
        const { llamadas } = await dibujar([
            // El Contexto llena casi toda la primera página del cuerpo…
            '### Introducción', '', '#### Contexto', '', ...Array.from({ length: 4 }, (_, i) => parrafo(`P${i}`, 50)).flatMap(p => [p, '']),
            // …y la Proposición, corta, no cabe en lo que queda (el caso de la muestra v3).
            '#### Proposición', '', parrafo('P8', 30), '', parrafo('P9', 30), '',
            '### I. Confiar', '', '#### Lectura', '', 'Texto del punto.',
        ].join('\n'));
        const pagina = (t: string) => llamadas.find(l => l.text === t)!.page;
        expect(pagina('P0')).toBe(2);
        // La Proposición pasa entera a la página siguiente (P8 y P9 juntos)…
        expect(pagina('P8')).toBe(3);
        expect(pagina('P9')).toBe(3);
        // …y el punto I empieza en esa misma página, no en una nueva.
        expect(pagina('Confiar')).toBe(3);
    });

    it('REGRESIÓN: un título principal no queda solo al pie (va con su subsección)', async () => {
        const { llamadas } = await dibujar([
            // La página queda a menos de la mitad…
            '### Intro', '', parrafo('P0', 80), '', parrafo('P1', 40), '',
            // …pero la subsección larga que sigue abre con un párrafo que no cabe en lo que queda.
            '### SEGUNDA', '', '#### Sub', '', parrafo('P3', 250), '', ...Array.from({ length: 4 }, (_, i) => parrafo(`P${i + 4}`, 120)).flatMap(p => [p, '']),
        ].join('\n'));
        const pagina = (t: string) => llamadas.find(l => l.text === t)!.page;
        expect(pagina('SEGUNDA')).toBe(pagina('Sub'));
        expect(pagina('Sub')).toBe(pagina('P3'));
    });

    it('una subsección corta no se reparte aunque su título y su primer párrafo quepan', async () => {
        const { llamadas } = await dibujar([
            // Queda lugar para el título y P8, pero no para P9.
            '### Introducción', '', '#### Contexto', '', ...Array.from({ length: 3 }, (_, i) => parrafo(`P${i}`, 50)).flatMap(p => [p, '']),
            '#### Proposición', '', parrafo('P8', 30), '', parrafo('P9', 60), '',
        ].join('\n'));
        const pagina = (t: string) => llamadas.find(l => l.text === t)!.page;
        expect(pagina('P0')).toBe(2);
        // P9 no cabe al pie: la Proposición entera pasa a la página 3, sin partirse.
        expect(paginasDe(llamadas, 'P9')).toEqual(new Set([3]));
        expect(pagina('Proposición')).toBe(3);
        expect(pagina('P8')).toBe(3);
    });
});
