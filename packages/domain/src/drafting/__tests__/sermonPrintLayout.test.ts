import { describe, it, expect } from 'vitest';
import {
    announcesNext,
    printQuotes,
    sermonCoverPassage,
    sermonPagePlan,
    sermonPrintBlocks,
    sermonPrintDocument,
    sermonPrintUnits,
    type SermonPrintBlock,
} from '../sermonPrintLayout';
import { runsText } from '../sermonDocument';

/**
 * El sermón impreso. Las formas salen del sermón «Todo lo que pidiereis al
 * Padre en mi nombre» (Juan 14:13-14, 2026-11-29), escrito a mano por el
 * fundador, y de los bloques que arma el Taller.
 */
const texto = (b: SermonPrintBlock): string => {
    switch (b.kind) {
        case 'heading': return b.text;
        case 'paragraph': case 'highlight': case 'passage': return runsText(b.runs);
        case 'verses': return b.verses.map(v => `${v.number} ${runsText(v.runs)}`).join('\n');
        case 'excerpt': return b.paragraphs.map(runsText).join('\n');
        case 'list': return b.items.map(runsText).join('\n');
    }
};

describe('sermonPrintBlocks — qué es cada bloque', () => {
    it('los párrafos «**13** texto» seguidos son UN bloque de versículos', () => {
        const b = sermonPrintBlocks('#### Lectura: Juan 14:13-14\n\n**13** Y todo lo que pidiereis.\n\n**14** Si algo pidiereis.\n\nY el texto sigue.');
        expect(b.map(x => x.kind)).toEqual(['heading', 'verses', 'paragraph']);
        const v = b[1] as Extract<SermonPrintBlock, { kind: 'verses' }>;
        expect(v.verses.map(x => x.number)).toEqual(['13', '14']);
        expect(runsText(v.verses[0]!.runs)).toBe('Y todo lo que pidiereis.');
    });

    it('un rótulo en negrita que no es número no es un versículo', () => {
        const b = sermonPrintBlocks('#### Lectura: Juan 14\n\n**Primero** les dice que va a prepararles lugar.\n\n**v13** solo.');
        expect(b.map(x => x.kind)).toEqual(['heading', 'paragraph', 'paragraph']);
    });

    it('la cita con la referencia en negrita es el pasaje del punto (Taller)', () => {
        const [b] = sermonPrintBlocks('> **Juan 14:13** — Y todo lo que pidiereis al Padre.');
        expect(b).toMatchObject({ kind: 'passage', reference: 'Juan 14:13' });
        expect(texto(b!)).toBe('Y todo lo que pidiereis al Padre.');
    });

    it('el extracto de un libro lleva su atribución, sin el id del sistema de citas', () => {
        const [b] = sermonPrintBlocks('> «La oración es dependencia.»\n>\n> — J. Autor, *Un libro* [S1]');
        expect(b!.kind).toBe('excerpt');
        const atribucion = (b as Extract<SermonPrintBlock, { kind: 'excerpt' }>).attribution!;
        expect(runsText(atribucion)).toBe('— J. Autor, Un libro');
        // El título de la obra conserva su cursiva.
        expect(atribucion.find(r => r.text === 'Un libro')?.italic).toBe(true);
    });

    it('«[p. 45]» al final de la atribución es del texto: no se borra', () => {
        const [b] = sermonPrintBlocks('> «Texto.»\n>\n> — Calvino, Institución III.20.1 [p. 45]');
        expect(runsText((b as Extract<SermonPrintBlock, { kind: 'excerpt' }>).attribution!)).toBe('— Calvino, Institución III.20.1 [p. 45]');
    });

    it('un diálogo con raya no es un extracto', () => {
        const [b] = sermonPrintBlocks('> Le preguntó:\n>\n> —¿Quién eres?');
        expect(b!.kind).toBe('highlight');
    });

    it('REGRESIÓN: el pasaje escrito con `<br/>` no deja un renglón en blanco tras la referencia', () => {
        const [b] = sermonPrintBlocks('> **Jonás 4:6**<br/>6 Y preparó Jehová Dios una calabacera.');
        expect(b).toMatchObject({ kind: 'passage', reference: 'Jonás 4:6' });
        expect((b as Extract<SermonPrintBlock, { kind: 'passage' }>).runs[0]!.lineBreak).toBeFalsy();
    });

    it('REGRESIÓN: un emoji en una referencia cruzada no rompe la exportación', () => {
        const [, lista] = sermonPrintBlocks('## Referencias cruzadas\n\n1. 🙏 "Pedid" (Mt 7:7)');
        const item = (lista as Extract<SermonPrintBlock, { kind: 'list' }>).items[0]!;
        expect(item.find(r => r.accent)?.text).toBe('(Mt 7:7)');
        // Exactamente la cita en cursiva: ni una letra corrida por el emoji.
        expect(item.filter(r => r.italic).map(r => r.text)).toEqual(['“Pedid”']);
    });

    it('fuera de una lectura, «**1** Primero…» es un punto numerado, no un versículo', () => {
        const b = sermonPrintBlocks('#### Exposición\n\n**1** Primero, la oración.\n\n**3** cosas que Dios hace:');
        expect(b.map(x => x.kind)).toEqual(['heading', 'paragraph', 'paragraph']);
    });

    it('los títulos conservan su cursiva y llevan comillas tipográficas', () => {
        const [h] = sermonPrintBlocks('### La palabra *paraklētos* y el "Yo soy"');
        const runs = (h as Extract<SermonPrintBlock, { kind: 'heading' }>).runs;
        expect(runs.find(r => r.text === 'paraklētos')?.italic).toBe(true);
        expect(runsText(runs)).toContain('“Yo soy”');
    });

    it('cualquier otra cita es una frase destacada', () => {
        const [b] = sermonPrintBlocks('> **Cristo no dijo "cualquier cosa, me llaman". Dijo "yo lo haré".**');
        expect(b!.kind).toBe('highlight');
        expect(texto(b!)).toBe('Cristo no dijo “cualquier cosa, me llaman”. Dijo “yo lo haré”.');
    });

    it('referencias cruzadas: la cita en cursiva y la referencia en dorado; la nota de después queda igual', () => {
        const [, lista] = sermonPrintBlocks('#### Referencias cruzadas\n\n* "Pedid, y recibiréis" (Jn 16:24).\\\n  Una nota del pastor (Ro 8:32).');
        const item = (lista as Extract<SermonPrintBlock, { kind: 'list' }>).items[0]!;
        expect(lista).toMatchObject({ style: 'crossReferences' });
        expect(item.find(r => r.text.includes('Pedid'))?.italic).toBe(true);
        expect(item.find(r => r.text === '(Jn 16:24)')).toMatchObject({ accent: true, bold: true });
        // La referencia de la nota, después del salto, no se pinta.
        expect(item.filter(r => r.accent)).toHaveLength(1);
        expect(item.find(r => r.text.includes('Una nota'))?.italic).toBeFalsy();
    });

    it('sin referencia en el primer renglón, la de la nota tampoco se pinta', () => {
        const [, lista] = sermonPrintBlocks('#### Referencias cruzadas\n\n* "Pedid, y recibiréis".\\\n  Ver también (Ro 8:32).');
        expect((lista as Extract<SermonPrintBlock, { kind: 'list' }>).items[0]!.some(r => r.accent)).toBe(false);
    });

    it('una abreviatura que BIBLE_REF_PATTERN no conoce («Flp») también es referencia', () => {
        const [, lista] = sermonPrintBlocks('#### Referencias cruzadas\n\n* "Y la paz de Dios" (Flp 4:7).');
        expect((lista as Extract<SermonPrintBlock, { kind: 'list' }>).items[0]!.some(r => r.accent && r.text === '(Flp 4:7)')).toBe(true);
    });

    it('la lista bajo «Fuentes consultadas» es de fuentes; otra lista, simple', () => {
        const b = sermonPrintBlocks('### Fuentes consultadas\n\n1. Una obra.\n\n### Conclusión\n\n1. Pide.');
        expect(b.filter(x => x.kind === 'list').map(x => (x as Extract<SermonPrintBlock, { kind: 'list' }>).style)).toEqual(['sources', 'plain']);
    });

    it('REGRESIÓN: la nota «\\*\\* Es verdad…» sale con sus asteriscos, sin barras', () => {
        const [, lista] = sermonPrintBlocks('#### Referencias cruzadas\n\n* "El que no escatimó" (Ro 8:32).\\\n  \\*\\* Es verdad que este pasaje.');
        expect(texto(lista!)).toContain('** Es verdad');
        expect(texto(lista!)).not.toContain('\\');
    });
});

describe('printQuotes', () => {
    it('comillas que abren y cierran, y el apóstrofo', () => {
        expect(runsText(printQuotes([{ text: 'Dijo: "yo lo haré". O\'Connor' }]))).toBe('Dijo: “yo lo haré”. O’Connor');
    });
    it('después de «¡» y «¿» la comilla abre; pegada al hebreo (gershayim) no se toca', () => {
        expect(runsText(printQuotes([{ text: '¡"Hola"! ¿"Qué"?' }]))).toBe('¡“Hola”! ¿“Qué”?');
        expect(runsText(printQuotes([{ text: 'el תנ"ך' }]))).toBe('el תנ"ך');
    });
    it('la comilla que abre un tramo nuevo después de un espacio de otro tramo', () => {
        expect(runsText(printQuotes([{ text: 'dice ' }, { text: '"todo"', bold: true }]))).toBe('dice “todo”');
    });
});

describe('portada', () => {
    it('el pasaje del sermón, con raya en el rango', () => {
        expect(sermonCoverPassage(['Juan 14:13-14'], [])).toBe('Juan 14:13–14');
    });
    it('sin pasaje guardado, el de la primera lectura; sin lectura, ninguno', () => {
        const b = sermonPrintBlocks('#### Contexto\n\nTexto.\n\n#### Lectura del pasaje: Juan 14:1-14\n\n#### Lectura: Juan 14:13');
        expect(sermonCoverPassage([], b)).toBe('Juan 14:1–14');
        expect(sermonCoverPassage([], sermonPrintBlocks('#### Lectura: en voz alta'))).toBeNull();
    });
    it('el documento: rótulo de serie o «Sermón», autor y fuentes del sistema de citas al final', () => {
        const base = { title: 'T', content: 'Texto.', bibleReferences: [], createdAt: new Date(2026, 10, 26), citationManifest: undefined, bibliography: [{ title: 'Una obra', usedFor: 'contexto' }] };
        const d = sermonPrintDocument(base as never, { author: 'Ricardo Cerda', series: 'Juan' });
        expect(d.cover).toMatchObject({ label: 'Serie · Juan', author: 'Ricardo Cerda', date: '26 de noviembre de 2026' });
        expect(sermonPrintDocument(base as never).cover).toMatchObject({ label: 'Sermón', author: null });
        expect(sermonPrintDocument({ ...base, title: 'El "Yo soy"' } as never).cover.title).toBe('El “Yo soy”');
        expect(d.blocks.map(b => b.kind)).toEqual(['paragraph', 'heading', 'list']);
        expect(d.blocks[1]).toMatchObject({ level: 1, text: 'Fuentes consultadas' });
    });
});

describe('paginación', () => {
    const par = (n: number): string => Array.from({ length: n }, (_, i) => `Párrafo ${i} ${'palabra '.repeat(30)}`).join('\n\n');

    it('unidades: la sección principal y cada subsección con lo suyo', () => {
        const b = sermonPrintBlocks('### I. Punto\n\nSuelto.\n\n#### Exposición\n\nUno.\n\nDos.\n\n#### Aplicación\n\n1. Pide.');
        expect(sermonPrintUnits(b)).toEqual([
            { start: 0, end: 1, main: true },
            { start: 1, end: 2, main: false },
            { start: 2, end: 5, main: false },
            { start: 5, end: 7, main: false },
        ]);
    });

    it('una subsección corta va encadenada entera; la larga sólo encadena el título y lo que anuncia «…:»', () => {
        const b = sermonPrintBlocks(`#### Corta\n\nUno.\n\nDos.\n\n#### Larga\n\n${par(30)}\n\nEsto anuncia:\n\n* algo`);
        const plan = sermonPagePlan(b);
        expect(plan.slice(0, 3).map(p => p.keepWithNext)).toEqual([true, true, false]);
        const larga = b.findIndex(x => x.kind === 'heading' && x.text === 'Larga');
        expect(plan[larga]!.keepWithNext).toBe(true);
        expect(plan[larga + 2]!.keepWithNext).toBe(false);
        const anuncia = b.findIndex(x => announcesNext(x));
        expect(plan[anuncia]!.keepWithNext).toBe(true);
    });

    it('una sección principal abre página sólo si la actual está ocupada en más de la mitad', () => {
        const casiLlena = sermonPrintBlocks(`### Introducción\n\n${par(5)}\n\n### I. Punto\n\nUno.`);
        const pocoLlena = sermonPrintBlocks(`### Introducción\n\n${par(2)}\n\n### I. Punto\n\nUno.`);
        const punto = (b: SermonPrintBlock[]) => b.findIndex(x => x.kind === 'heading' && x.text === 'I. Punto');
        expect(sermonPagePlan(casiLlena)[punto(casiLlena)]!.pageBreakBefore).toBe(true);
        expect(sermonPagePlan(pocoLlena)[punto(pocoLlena)]!.pageBreakBefore).toBe(false);
        // La primera sección nunca abre página: ya empieza en una.
        expect(sermonPagePlan(casiLlena)[0]!.pageBreakBefore).toBe(false);
    });

    it('REGRESIÓN: un título principal no queda solo al pie aunque la página esté a menos de la mitad', () => {
        // Página poco llena, pero la subsección que sigue (corta) no cabe en lo que queda.
        const b = sermonPrintBlocks(`### Introducción\n\n${par(3)}\n\n### Segunda\n\n#### Sub\n\n${par(4)}`);
        const segunda = b.findIndex(x => x.kind === 'heading' && x.text === 'Segunda');
        expect(sermonPagePlan(b)[segunda]!.pageBreakBefore).toBe(true);
    });
});

describe('atribuciones en el documento impreso', () => {
    const base = { title: 'T', content: 'Texto.', createdAt: new Date(2026, 10, 26), citationManifest: undefined, bibliography: [] };

    it('un sermón con pasaje cierra con el aviso de la RVR1960 que piden las Sociedades Bíblicas', () => {
        const d = sermonPrintDocument({ ...base, bibleReferences: ['Jonás 4:5-11'] } as never);
        const texto = JSON.stringify(d.blocks);
        expect(texto).toContain('Atribuciones');
        expect(texto).toContain('Reina-Valera 1960™ © Sociedades Bíblicas en América Latina, 1960');
        expect(texto).toContain('Utilizado con permiso.');
    });

    it('sin pasaje, no hay sección de atribuciones', () => {
        const d = sermonPrintDocument({ ...base, bibleReferences: [] } as never);
        expect(JSON.stringify(d.blocks)).not.toContain('Atribuciones');
    });
});
