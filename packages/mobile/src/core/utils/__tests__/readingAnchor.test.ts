import { describe, expect, it } from '@jest/globals';
import type { PageFragment } from '@dosfilos/domain';

import { pageForOffset, pageStartOffset, type AnchorBlock } from '../readingAnchor';

// Tres bloques: un subtítulo (oración en 0) y dos párrafos de tres oraciones.
const blocks: AnchorBlock[] = [
    { units: [{ sourceStart: 0 }] },
    { units: [{ sourceStart: 10 }, { sourceStart: 40 }, { sourceStart: 70 }] },
    { units: [{ sourceStart: 100 }, { sourceStart: 130 }, { sourceStart: 160 }] },
];
const f = (block: number, from: number, to: number): PageFragment => ({ block, from, to });

// Letra chica: dos páginas. Letra grande: cuatro.
const chica: PageFragment[][] = [[f(0, 0, 1), f(1, 0, 3)], [f(2, 0, 3)]];
const grande: PageFragment[][] = [[f(0, 0, 1), f(1, 0, 1)], [f(1, 1, 3)], [f(2, 0, 2)], [f(2, 2, 3)]];

describe('DOMINGO SEGURO: el lugar de lectura es el texto, no el número de página', () => {
    it('dónde empieza cada página', () => {
        expect(pageStartOffset(chica[1], blocks)).toBe(100);
        expect(pageStartOffset(grande[1], blocks)).toBe(40);
        expect(pageStartOffset(grande[3], blocks)).toBe(160);
        expect(pageStartOffset(undefined, blocks)).toBeNull();
        expect(pageStartOffset([f(9, 0, 1)], blocks)).toBeNull();
    });

    it('agrandar la letra en la página 2 lleva a la página que contiene ese texto (la 3), no a la 2', () => {
        const at = pageStartOffset(chica[1], blocks)!;
        expect(pageForOffset(grande, blocks, at)).toBe(2);
    });

    it('achicar la letra en la última página vuelve a la que la contiene', () => {
        const at = pageStartOffset(grande[3], blocks)!;
        expect(pageForOffset(chica, blocks, at)).toBe(1);
        expect(pageForOffset(chica, blocks, pageStartOffset(grande[1], blocks)!)).toBe(0);
    });

    it('un fragmento vacío al frente no corre el ancla; un punto antes de todo va a la primera', () => {
        expect(pageStartOffset([f(9, 0, 1), f(2, 1, 3)], blocks)).toBe(130);
        expect(pageForOffset(grande, blocks, -5)).toBe(0);
    });
});
