import { describe, it, expect } from 'vitest';
import { detachSermonFromSeries, linkSermonToPericope, pericopeOptions, pericopesFreedBySeriesChange } from '../pericopeLink';

const p = (id: string, draftId?: string) => ({ id, week: Number(id.slice(1)), title: `T${id}`, description: '', passage: `Jonás ${id.slice(1)}`, ...(draftId ? { draftId } : {}) });
const serie = (...ps: ReturnType<typeof p>[]) => ({ draftIds: ps.filter((x) => x.draftId).map((x) => x.draftId!), metadata: { plannedSermons: ps } });

describe('asociar un sermón a una perícopa (D6, fase 2.7)', () => {
    it('las opciones dicen qué perícopa está ocupada por OTRO sermón', () => {
        const o = pericopeOptions(serie(p('p1', 'a'), p('p2'), p('p3', 'yo')), 'yo');
        expect(o.map((x) => x.occupiedBy)).toEqual(['a', null, null]);
    });

    it('perícopa libre: el sermón la ocupa y entra en draftIds', () => {
        const r = linkSermonToPericope(serie(p('p1', 'a'), p('p2')), 'p2', 'yo');
        expect(r.plannedSermons[1]!.draftId).toBe('yo');
        expect(r.replaced).toBeNull();
        expect(r.draftIds).toEqual(['a', 'yo']);
    });

    it('si ya ocupaba otra perícopa de la serie, se mueve', () => {
        const r = linkSermonToPericope(serie(p('p1', 'yo'), p('p2')), 'p2', 'yo');
        expect(r.plannedSermons[0]!.draftId).toBeUndefined();
        expect(r.plannedSermons[1]!.draftId).toBe('yo');
    });

    it('REGRESIÓN: reemplazar dice a quién y lo suelta de draftIds', () => {
        const r = linkSermonToPericope(serie(p('p1', 'a'), p('p2')), 'p1', 'yo');
        expect(r.replaced).toBe('a');
        expect(r.draftIds).toEqual(['yo']);
    });

    it('perícopa que ya no existe: error claro', () => {
        expect(() => linkSermonToPericope(serie(p('p1')), 'px', 'yo')).toThrow(/perícopa/);
    });

    it('sacar un sermón de una serie lo quita de las listas y deja libre su perícopa', () => {
        const r = detachSermonFromSeries({ ...serie(p('p1', 'yo'), p('p2', 'a')), sermonIds: ['yo', 'a'] }, 'yo');
        expect(r.draftIds).toEqual(['a']);
        expect(r.sermonIds).toEqual(['a']);
        expect(r.plannedSermons.map((x) => x.draftId)).toEqual([undefined, 'a']);
    });

    it('cuántas perícopas quedan libres al cambiar de serie (para confirmar antes)', () => {
        const series = [{ id: 'A', ...serie(p('p1', 'yo'), p('p2', 'otro')) }, { id: 'B', ...serie(p('p1')) }];
        const sermones = [{ id: 'yo', seriesId: 'A' }, { id: 'otro', seriesId: 'A' }, { id: 'suelto', seriesId: 'B' }, { id: 'nada' }];
        expect(pericopesFreedBySeriesChange(sermones, series, 'B')).toBe(2);
        expect(pericopesFreedBySeriesChange(sermones, series, null)).toBe(2);
        // Quedarse en la misma serie no suelta nada.
        expect(pericopesFreedBySeriesChange(sermones, series, 'A')).toBe(0);
        expect(pericopesFreedBySeriesChange([{ id: 'yo', seriesId: 'X' }], series, null)).toBe(0);
    });
});
