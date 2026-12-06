import { describe, it, expect } from 'vitest';
import { bibleRefFromHref, linkBibleReferences } from '../sermonBibleLinks';

const destinos = (md: string) => [...md.matchAll(/\]\(#bible-([^)]+)\)/g)].map((m) => decodeURIComponent(m[1] ?? ""));
const textos = (md: string) => [...md.matchAll(/\[([^\]]+)\]\(#bible-/g)].map((m) => m[1] ?? "");

describe('linkBibleReferences', () => {
    it('enlaza una referencia con libro', () => {
        expect(destinos(linkBibleReferences('Leer Juan 3:16 hoy'))).toEqual(['Juan 3:16']);
    });

    it('REGRESIÓN (fundador, 2026-12-01): «Salmo 1:1-3; 1:6» enlaza también 1:6 con el libro de antes', () => {
        const md = linkBibleReferences('**Pasaje Central:** Salmo 1:1-3; 1:6');
        expect(destinos(md)).toEqual(['Salmo 1:1-3', 'Salmo 1:6']);
        // El texto que se ve no cambia.
        expect(textos(md)).toEqual(['Salmo 1:1-3', '1:6']);
        expect(md.replace(/\[([^\]]+)\]\(#bible-[^)]+\)/g, '$1')).toBe('**Pasaje Central:** Salmo 1:1-3; 1:6');
    });

    it('varias seguidas con punto y coma heredan el mismo libro', () => {
        expect(destinos(linkBibleReferences('Ver 1 Pedro 2:11-12; 3:1; 4:7-8.'))).toEqual(['1 Pedro 2:11-12', '1 Pedro 3:1', '1 Pedro 4:7-8']);
    });

    it('REVISIÓN: con coma no se hereda («Juan 3:16, 10:30 de la mañana» es una hora)', () => {
        expect(destinos(linkBibleReferences('Leemos Juan 3:16, 10:30 de la mañana'))).toEqual(['Juan 3:16']);
    });

    it('REVISIÓN: un enlace viejo con «📖» hereda el libro sin el emoji', () => {
        expect(destinos(linkBibleReferences('[📖 Juan 3:16](#bible-Juan%203%3A16); 3:17'))).toEqual(['Juan 3:16', 'Juan 3:17']);
    });

    it('REVISIÓN: un rango que cruza capítulos no se enlaza a medias', () => {
        expect(destinos(linkBibleReferences('Salmo 1:1; 1:6-8:9'))).toEqual(['Salmo 1:1']);
    });

    it('enlazar dos veces da lo mismo', () => {
        const una = linkBibleReferences('Salmo 1:1-3; 1:6');
        expect(linkBibleReferences(una)).toBe(una);
    });

    it('un libro nuevo no hereda: cada uno con el suyo', () => {
        expect(destinos(linkBibleReferences('Juan 3:16; Romanos 5:8'))).toEqual(['Juan 3:16', 'Romanos 5:8']);
    });

    it('un versículo suelto («, 18») o un número cualquiera no se enlaza', () => {
        expect(destinos(linkBibleReferences('Juan 3:16, 18 y luego 2 cosas'))).toEqual(['Juan 3:16']);
        expect(destinos(linkBibleReferences('Juan 3:16; 18'))).toEqual(['Juan 3:16']);
        expect(destinos(linkBibleReferences('Juan 3:16; son las 10:30'))).toEqual(['Juan 3:16']);
    });

    it('sin referencia antes, «1:6» solo no se enlaza', () => {
        expect(destinos(linkBibleReferences('Punto 1:6 del bosquejo'))).toEqual([]);
    });

    it('no corta un número más largo («1:1-3; 1:6:2» no es una referencia)', () => {
        expect(destinos(linkBibleReferences('Salmo 1:1-3; 1:6:2'))).toEqual(['Salmo 1:1-3']);
    });
});

describe('linkBibleReferences — títulos HTML del púlpito (D4)', () => {
    it('dentro de un `<h2>` el enlace va como `<a>`; fuera, como markdown', () => {
        const md = '<h2 data-section-slug="lectura">Lectura: Esdras 4:6-7</h2>\n\nDaniel 6:4 dice.';
        expect(linkBibleReferences(md)).toBe('<h2 data-section-slug="lectura">Lectura: <a href="#bible-Esdras%204%3A6-7">Esdras 4:6-7</a></h2>\n\n[Daniel 6:4](#bible-Daniel%206%3A4) dice.');
    });

    it('una línea de texto con «<h» no se toca', () => {
        expect(linkBibleReferences('Ver <hr> y Juan 3:16')).toBe('Ver <hr> y [Juan 3:16](#bible-Juan%203%3A16)');
    });
});

describe('bibleRefFromHref', () => {
    it('decodifica la referencia; un % suelto no lanza', () => {
        expect(bibleRefFromHref('#bible-Juan%203%3A16')).toBe('Juan 3:16');
        expect(bibleRefFromHref('#bible-100%')).toBe('100%');
    });
});
