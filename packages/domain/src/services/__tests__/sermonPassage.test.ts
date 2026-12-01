import { describe, it, expect } from 'vitest';
import { canonicalPassageKey, formatSermonPassage, normalizeSermonPassages, parseSermonPassage, sermonPassageBooks } from '../sermonPassage';

const f = (s: string) => {
    const p = parseSermonPassage(s);
    return p ? formatSermonPassage(p) : null;
};

describe('el pasaje como dato (fase 6.1)', () => {
    it('lo que ya está bien queda igual', () => {
        expect(f('Jonás 1:1-3')).toBe('Jonás 1:1-3');
        expect(f('1 Pedro 2:18-25')).toBe('1 Pedro 2:18-25');
        expect(f('Juan 3:16')).toBe('Juan 3:16');
    });

    it('REGRESIÓN (medido en producción): «Daniel», «filemon», «hebreos 12 : 1-3»', () => {
        expect(f('Daniel')).toBe('Daniel');
        expect(f('filemon')).toBe('Filemón');
        expect(f('hebreos 12 : 1-3')).toBe('Hebreos 12:1-3');
    });

    it('sin acentos, abreviado, con punto o raya larga', () => {
        expect(f('jonas 1:1-3')).toBe('Jonás 1:1-3');
        expect(f('Stg 3:1-5')).toBe('Santiago 3:1-5');
        expect(f('Flp 2:5-11')).toBe('Filipenses 2:5-11');
        expect(f('Mat. 5.1–12')).toBe('Mateo 5:1-12');
        expect(f('1pedro 1:3')).toBe('1 Pedro 1:3');
        expect(f('Salmo 23')).toBe('Salmo 23');
    });

    it('varios capítulos y de un capítulo a otro', () => {
        expect(f('Romanos 5-8')).toBe('Romanos 5-8');
        expect(f('Juan 3:16-4:2')).toBe('Juan 3:16-4:2');
    });

    it('ambiguo: «Jn 5» es Juan (Jonás tiene 4 capítulos)', () => {
        expect(f('Jn 5:24')).toBe('Juan 5:24');
    });

    it('lo que no es un pasaje, null (capítulo que el libro no tiene, palabra cualquiera)', () => {
        expect(f('Jonás 9:1')).toBeNull();
        expect(f('Introducción')).toBeNull();
        expect(f('')).toBeNull();
    });

    it('varios juntos: se separan, se normalizan y lo que no se reconoce se conserva', () => {
        expect(normalizeSermonPassages(['rut 1:1; Rut 2:1, rut 3:1', 'Texto suelto'])).toEqual({
            references: ['Rut 1:1', 'Rut 2:1', 'Rut 3:1', 'Texto suelto'],
            unrecognized: ['Texto suelto'],
        });
        expect(normalizeSermonPassages(['Juan 3:16, 18']).references).toEqual(['Juan 3:16, 18'].map(() => 'Juan 3:16, 18'));
    });

    it('orden canónico y libros', () => {
        expect(canonicalPassageKey(['Génesis 1:1'])).toBeLessThan(canonicalPassageKey(['Apocalipsis 1:1']));
        expect(canonicalPassageKey(['Juan 3:16'])).toBeLessThan(canonicalPassageKey(['Juan 10:1']));
        expect(canonicalPassageKey([])).toBe(Number.MAX_SAFE_INTEGER);
        expect(sermonPassageBooks(['Rut 1:1; Juan 3:16', 'rut 2:1']).map((b) => b.nameEs)).toEqual(['Rut', 'Juan']);
    });
});

import { legacyCategoryTag } from '../sermonPassage';
describe('D3: categoría → etiqueta', () => {
    it('las claves viejas pasan a su nombre; «otro» y vacía no dan etiqueta; lo demás queda', () => {
        expect(legacyCategoryTag('adoracion')).toBe('Adoración');
        expect(legacyCategoryTag('Familia')).toBe('Familia');
        expect(legacyCategoryTag('otro')).toBeNull();
        expect(legacyCategoryTag('  ')).toBeNull();
        expect(legacyCategoryTag(undefined)).toBeNull();
        expect(legacyCategoryTag('Semana Santa')).toBe('Semana Santa');
    });
});
