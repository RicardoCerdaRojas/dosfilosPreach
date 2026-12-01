import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { SermonEntity } from '@dosfilos/domain';
import { useSermonsListView } from '../useSermonsListView';

const s = (o: Record<string, unknown>) =>
    SermonEntity.createSummary({ userId: 'u1', title: 'Un sermón de prueba', bibleReferences: [], tags: [], status: 'published', updatedAt: new Date(2026, 9, 1), ...o } as never);

const SERMONES = [s({ id: 'pub' }), s({ id: 'arch', status: 'archived' }), s({ id: 'borr', status: 'draft', hasContent: true })];
const NOW = new Date(2026, 10, 30, 10);
const opciones = { sermons: SERMONES, seedOf: () => undefined, getSeriesName: () => null, now: NOW };

describe('estado de la lista (fase 3.7)', () => {
    it('el filtro de estado deja solo ese estado', () => {
        const { result } = renderHook(() => useSermonsListView(opciones));
        expect(result.current.listed.map((x) => x.id).sort()).toEqual(['arch', 'borr', 'pub']);
        act(() => result.current.setStatus('archived'));
        expect(result.current.listed.map((x) => x.id)).toEqual(['arch']);
        expect(result.current.filtering).toBe(true);
    });

    it('en «Estudios en curso» el estado (que no se ve) no cuenta como filtro', () => {
        const { result } = renderHook(() => useSermonsListView(opciones));
        act(() => result.current.setStatus('archived'));
        act(() => result.current.setTab('studies'));
        expect(result.current.filtering).toBe(false);
    });

    it('«Limpiar filtros» vuelve todo a cero', () => {
        const { result } = renderHook(() => useSermonsListView(opciones));
        act(() => {
            result.current.setStatus('draft');
            result.current.setPlan('none');
            result.current.setSearch('nada');
        });
        act(() => result.current.clearFilters());
        expect([result.current.status, result.current.plan, result.current.search]).toEqual(['all', 'all', '']);
        expect(result.current.filtering).toBe(false);
    });
});

describe('archivo de años (fase 6.2)', () => {
    const ARCHIVO = [
        s({ id: 'jonas', bibleReferences: ['Jonás 1:1-3'], tags: ['gracia'], timesPreached: 1, lastPreachedAt: new Date(2024, 5, 1), createdAt: new Date(2023, 0, 1) }),
        s({ id: 'juan', bibleReferences: ['juan 3:16'], tags: ['amor'], createdAt: new Date(2025, 2, 1) }),
        s({ id: 'gen', bibleReferences: ['Génesis 1:1'], tags: ['gracia'], createdAt: new Date(2025, 6, 1) }),
    ];
    const op = { sermons: ARCHIVO, seedOf: () => undefined, getSeriesName: () => null, now: NOW };

    it('opciones de los sermones del pastor: libros en orden canónico, años, etiquetas', () => {
        const { result } = renderHook(() => useSermonsListView(op));
        expect(result.current.options.books.map((b) => b.name)).toEqual(['Génesis', 'Jonás', 'Juan']);
        expect(result.current.options.years).toEqual([2025, 2024]);
        expect(result.current.options.tags).toEqual(['amor', 'gracia']);
    });

    it('filtra por libro (también si estaba escrito suelto), año, etiqueta y predicado', () => {
        const { result } = renderHook(() => useSermonsListView(op));
        act(() => result.current.archive.setBook('JHN'));
        expect(result.current.listed.map((x) => x.id)).toEqual(['juan']);
        act(() => { result.current.archive.setBook('all'); result.current.archive.setYear('2024'); });
        expect(result.current.listed.map((x) => x.id)).toEqual(['jonas']);
        act(() => { result.current.archive.setYear('all'); result.current.archive.setTag('gracia'); result.current.archive.setPreached('no'); });
        expect(result.current.listed.map((x) => x.id)).toEqual(['gen']);
        expect(result.current.archive.active).toBe(2);
        expect(result.current.filtering).toBe(true);
        act(() => result.current.clearFilters());
        expect(result.current.listed).toHaveLength(3);
        // «Limpiar» también suelta libro y año.
        act(() => { result.current.archive.setBook('JHN'); result.current.archive.setYear('2025'); });
        act(() => result.current.clearFilters());
        expect([result.current.archive.book, result.current.archive.year, result.current.archive.active]).toEqual(['all', 'all', 0]);
    });

    it('REGRESIÓN (revisión): un filtro puesto cuyo valor ya no está sigue en su lista (no dice «Todos» mientras filtra)', () => {
        const { result } = renderHook(() => useSermonsListView(op));
        act(() => { result.current.archive.setYear('2019'); result.current.archive.setBook('RUT'); result.current.archive.setTag('perdida'); });
        expect(result.current.listed).toHaveLength(0);
        expect(result.current.options.years).toContain(2019);
        expect(result.current.options.books.map((b) => b.name)).toContain('Rut');
        expect(result.current.options.tags).toContain('perdida');
    });

    it('orden «Biblia» y se recuerda', () => {
        const { result, unmount } = renderHook(() => useSermonsListView(op));
        act(() => result.current.setSort('canonical'));
        expect(result.current.listed.map((x) => x.id)).toEqual(['gen', 'jonas', 'juan']);
        unmount();
        const otra = renderHook(() => useSermonsListView(op));
        expect(otra.result.current.sort).toBe('canonical');
    });
});
