import { describe, expect, it } from 'vitest';
import { bookIdFromOsis } from '@dosfilos/domain';
import {
    AUTORES,
    CONFESIONES_DE_LA_BIBLIOTECA,
    NOMBRE_INGLES,
    libroDeConfesion,
    textoDePrueba,
} from '../../../../scripts/confesiones/librosDeConfesiones';
import { loadLocalSeed } from '../loader';
import { citaDeSeccion } from '../librosDeLaPlataforma';
import { chunkStructuredMarkdown } from '../../../library/markdownChunker';
import { sanitizeExtractedText } from '../../../library/sanitizeExtractedText';
import { libroDelTitulo, refsDeFragmento } from '../../../library/pasajes/refsDeTexto';

/** Las mismas opciones que `indexStructuredDocument`. */
const COMO_EL_INDEXADOR = { maxChars: 2000, minChars: 200, overlapChars: 150 };

/** «Rom.1.19-Rom.1.20» → las claves de capítulo que nombra (`ROM.1`). */
function capitulosDe(osis: string): string[] {
    const claves = new Set<string>();
    const puntos = osis.split('-').map((p) => p.split('.'));
    for (const [libro, cap] of puntos) {
        const id = bookIdFromOsis(libro ?? '');
        if (id && cap) claves.add(`${id}.${cap}`);
    }
    // Un rango de capítulos («Isa.53-Isa.55») nombra también los del medio.
    const [a, b] = puntos;
    if (a && b && a[0] === b[0] && Number(b[1]) > Number(a[1]) + 1) {
        for (let c = Number(a[1]) + 1; c < Number(b[1]); c++) claves.add(`${bookIdFromOsis(a[0]!)}.${c}`);
    }
    return [...claves];
}

describe('textoDePrueba', () => {
    it('pasa OSIS a una cita legible', () => {
        expect(textoDePrueba('Rom.1.32')).toBe('Romans 1:32');
        expect(textoDePrueba('Rom.1.19-Rom.1.20')).toBe('Romans 1:19-20');
        expect(textoDePrueba('Ps.19.1-Ps.20.3')).toBe('Psalm 19:1-20:3');
        expect(textoDePrueba('Isa.53')).toBe('Isaiah 53');
        expect(textoDePrueba('Isa.53-Isa.54')).toBe('Isaiah 53-54');
        expect(textoDePrueba('1Cor.2.13-1Cor.2.14')).toBe('1 Corinthians 2:13-14');
        expect(textoDePrueba('Gen.50.20-Exod.1.1')).toBe('Genesis 50:20 - Exodus 1:1');
    });

    it('lo que no entiende sale tal cual', () => {
        expect(textoDePrueba('Bar.3.1')).toBe('Bar.3.1');
        expect(textoDePrueba('Rom.x.1')).toBe('Rom.x.1');
        expect(textoDePrueba('Rom.1.1.1')).toBe('Rom.1.1.1');
    });

    it('cada nombre inglés lo reconoce el índice de pasajes como su libro', () => {
        for (const [osis, nombre] of Object.entries(NOMBRE_INGLES)) {
            expect(refsDeFragmento(`See ${nombre} 1:1.`, []), osis).toContain(`${bookIdFromOsis(osis)}.1.1`);
        }
    });
});

describe.each(CONFESIONES_DE_LA_BIBLIOTECA)('libro de %s', (id) => {
    const { ficha, markdown } = libroDeConfesion(id);
    const semilla = loadLocalSeed(id)!;
    const encabezados = [...markdown.matchAll(/^## (.+)$/gm)].map((m) => m[1]!);
    const chunks = chunkStructuredMarkdown(sanitizeExtractedText(markdown).text, COMO_EL_INDEXADOR);

    it('la ficha: libro de la plataforma, dominio público, cita del catálogo', () => {
        expect(ficha.id).toBe(`pd-${id}`);
        expect(ficha.license).toBe('Public Domain');
        expect(ficha.ingestionStatus).toBe('approved_full_ingestion');
        expect(ficha.author).toBe(AUTORES[id]);
        expect(ficha.citation.short).toContain('{section_reference}');
        expect(ficha.expectedSections).toBe(semilla.sections.length);
        expect(ficha.coreStores).toEqual([]);
    });

    it('«Art.» solo delante de un número', () => {
        for (const e of encabezados) expect(e, e).not.toMatch(/Art\. (?!\d)/);
    });

    it('un encabezado por sección, sin repetir, en el orden de la semilla', () => {
        expect(encabezados).toHaveLength(semilla.sections.length);
        expect(new Set(encabezados).size).toBe(encabezados.length);
        const orden = [...semilla.sections].sort((a, b) => a.order - b.order).map((s) => s.sectionReference);
        encabezados.forEach((e, i) => expect(e).toBe(citaDeSeccion(ficha, orden[i]!)));
    });

    it('cada fragmento queda dentro de una sola sección, y toda sección tiene fragmento', () => {
        const conSeccion = chunks.filter((c) => c.section && encabezados.includes(c.section));
        expect(new Set(conSeccion.map((c) => c.section)).size).toBe(encabezados.length);
        // Lo único fuera de una sección es la cabecera (título, fuente, licencia).
        for (const c of chunks.filter((c) => !conSeccion.includes(c))) {
            expect(c.text).not.toMatch(/Proof texts:/);
        }
    });

    it('la nota de la edición va en su sección, dentro del mismo fragmento que la sección', () => {
        const sorted = [...semilla.sections].sort((a, b) => a.order - b.order);
        const cuerpos = markdown.split(/^## .+$/m).slice(1);
        sorted.forEach((s, i) => {
            if (s.note) expect(cuerpos[i], s.sectionReference).toContain(`Note: ${s.note}`);
            else expect(cuerpos[i], s.sectionReference).not.toContain('Note:');
        });
        if (id.endsWith('-american')) expect(sorted.some((s) => s.note)).toBe(true);
        for (const c of chunks.filter((c) => /Note: /.test(c.text))) expect(encabezados).toContain(c.section);
    });

    it('ni el título ni los encabezados inventan pasajes', () => {
        expect(libroDelTitulo(ficha.title)).toBeNull();
        for (const e of encabezados) expect(refsDeFragmento('', [ficha.title, e], null), e).toEqual([]);
    });

    it('los textos de prueba de cada sección llegan como claves de pasaje', () => {
        const porSeccion = new Map<string, Set<string>>();
        for (const c of chunks) {
            if (!c.section) continue;
            const refs = refsDeFragmento(c.text, c.sectionPath, libroDelTitulo(ficha.title));
            const acc = porSeccion.get(c.section) ?? new Set<string>();
            refs.forEach((r) => acc.add(r));
            porSeccion.set(c.section, acc);
        }
        let comprobadas = 0;
        const sorted = [...semilla.sections].sort((a, b) => a.order - b.order);
        sorted.forEach((s, i) => {
            const refs = porSeccion.get(encabezados[i]!) ?? new Set();
            for (const p of s.proofTexts ?? []) {
                // Capítulo entero de un nombre de menos de 4 letras («Job 38-41»): el
                // índice no lo toma en prosa a propósito («job 5» es una palabra).
                const libro = p.split('.')[0]!;
                if (!/\.\d+\.\d+/.test(p) && (NOMBRE_INGLES[libro] ?? '').replace(/\s/g, '').length < 4) continue;
                for (const cap of capitulosDe(p)) {
                    // El índice guarda hasta 120 claves por fragmento: con tantas, alguna puede faltar.
                    if (refs.size >= 120) continue;
                    expect(refs.has(cap), `${encabezados[i]} ${p} → ${cap}`).toBe(true);
                    comprobadas++;
                }
            }
        });
        const conPruebas = semilla.sections.some((s) => s.proofTexts?.length);
        if (conPruebas) expect(comprobadas).toBeGreaterThan(0);
    });

    it('la cabecera dice de dónde sale el texto y, si es del compendium, su licencia', () => {
        const cabecera = markdown.slice(0, markdown.indexOf('\n## '));
        if (id === 'augsburg-confession') {
            // Sin el nombre ni la marca de Project Gutenberg, en el texto ni en la ficha.
            expect(markdown).not.toMatch(/gutenberg/i);
            expect(ficha.rightsStatus).not.toMatch(/gutenberg/i);
            expect(cabecera).not.toContain('Apache');
        } else {
            expect(cabecera).toContain(ficha.sourceUrl);
            expect(cabecera).toContain('Apache License, Version 2.0');
        }
    });
});

describe('libroDeConfesion', () => {
    it('no arma libros de lo que no está en la semilla', () => {
        expect(() => libroDeConfesion('chicago-statement-inerrancy-1978')).toThrow();
        expect(() => libroDeConfesion('schaff-creeds-vol-1')).toThrow();
    });
});
