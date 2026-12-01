import { describe, it, expect } from 'vitest';
import { linkBibleReferences } from '../sermonBibleLinks';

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

    it('varias seguidas, con coma o punto y coma, heredan el mismo libro', () => {
        expect(destinos(linkBibleReferences('Ver 1 Pedro 2:11-12, 3:1; 4:7-8.'))).toEqual(['1 Pedro 2:11-12', '1 Pedro 3:1', '1 Pedro 4:7-8']);
    });

    it('un libro nuevo no hereda: cada uno con el suyo', () => {
        expect(destinos(linkBibleReferences('Juan 3:16; Romanos 5:8'))).toEqual(['Juan 3:16', 'Romanos 5:8']);
    });

    it('un versículo suelto («, 18») o un número cualquiera no se enlaza', () => {
        expect(destinos(linkBibleReferences('Juan 3:16, 18 y luego 2 cosas'))).toEqual(['Juan 3:16']);
        expect(destinos(linkBibleReferences('Juan 3:16; son las 10:30'))).toEqual(['Juan 3:16']);
    });

    it('sin referencia antes, «1:6» solo no se enlaza', () => {
        expect(destinos(linkBibleReferences('Punto 1:6 del bosquejo'))).toEqual([]);
    });

    it('no corta un número más largo («1:1-3; 1:6:2» no es una referencia)', () => {
        expect(destinos(linkBibleReferences('Salmo 1:1-3; 1:6:2'))).toEqual(['Salmo 1:1-3']);
    });
});
