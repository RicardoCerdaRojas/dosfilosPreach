import { describe, expect, it } from 'vitest';
import { esAprobable, filtrarSecciones, porRevisar, sinEtiquetar } from '../revisionDeNiveles';

/** Filtros del panel de confesiones y regla de «aprobable» (2026-12-05). */
const s = (id: string, doctrineLevel?: 'core' | 'distinctive' | 'open-evangelical', reviewStatus?: 'pending-pastoral-review' | 'reviewed') =>
    ({ id, doctrineLevel, reviewStatus });

const secciones = [
    s('a', 'core', 'pending-pastoral-review'),
    s('b', 'distinctive', 'pending-pastoral-review'),
    s('c', 'distinctive', 'reviewed'),
    s('d'),
    s('e', 'open-evangelical'),
    s('f', 'core'),
];
const ids = (xs: Array<{ id: string }>) => xs.map((x) => x.id);

describe('filtrarSecciones', () => {
    it('cada filtro', () => {
        expect(ids(filtrarSecciones(secciones, 'all'))).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
        expect(ids(filtrarSecciones(secciones, 'pending'))).toEqual(['a', 'b', 'e', 'f']);
        expect(ids(filtrarSecciones(secciones, 'untagged'))).toEqual(['d']);
        expect(ids(filtrarSecciones(secciones, 'core'))).toEqual(['a', 'f']);
        expect(ids(filtrarSecciones(secciones, 'distinctive'))).toEqual(['b', 'c']);
        expect(ids(filtrarSecciones(secciones, 'open-evangelical'))).toEqual(['e']);
    });

    it('las aprobables de «distintivas» excluyen las ya revisadas', () => {
        expect(ids(filtrarSecciones(secciones, 'distinctive').filter(esAprobable))).toEqual(['b']);
    });

    it('sin nivel (o con uno que no existe) nunca es aprobable, aunque diga pendiente', () => {
        expect(esAprobable(s('x', undefined, 'pending-pastoral-review'))).toBe(false);
        expect(esAprobable({ doctrineLevel: 'otro' as never, reviewStatus: 'pending-pastoral-review' })).toBe(false);
    });
});

describe('progreso', () => {
    it('sin etiquetar y por revisar', () => {
        const p = { total: 160, etiquetadas: 150, revisadas: 40 };
        expect(sinEtiquetar(p)).toBe(10);
        expect(porRevisar(p)).toBe(110);
    });

    it('nunca negativo (revisada sin nivel, conteos de distinto instante)', () => {
        expect(porRevisar({ total: 3, etiquetadas: 0, revisadas: 1 })).toBe(0);
        expect(sinEtiquetar({ total: 3, etiquetadas: 4, revisadas: 0 })).toBe(0);
    });
});
