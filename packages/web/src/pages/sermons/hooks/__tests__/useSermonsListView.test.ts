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
        act(() => { result.current.archive.setYear('all'); result.current.archive.toggleTag('gracia'); result.current.archive.setPreached('no'); });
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
        act(() => { result.current.archive.setYear('2019'); result.current.archive.setBook('RUT'); result.current.archive.toggleTag('perdida'); });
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

describe('conteos del panel de filtros (fase 6)', () => {
    const LISTA = [
        s({ id: 'a', bibleReferences: ['Juan 1:1'], tags: ['amor'], createdAt: new Date(2025, 0, 1) }),
        // Una versión de «a»: se cuenta como UN sermón, como se ve en la lista.
        s({ id: 'a2', versionOf: 'a', bibleReferences: ['Juan 1:1'], tags: ['amor'], createdAt: new Date(2025, 1, 1) }),
        s({ id: 'b', bibleReferences: ['Rut 1:1'], tags: ['gracia'], createdAt: new Date(2024, 0, 1) }),
    ];
    const op = { sermons: LISTA, seedOf: () => undefined, getSeriesName: () => null, now: NOW };

    it('cuenta sermones como se ven (la versión va dentro) y el total sin filtros', () => {
        const { result } = renderHook(() => useSermonsListView(op));
        expect(result.current.counts?.book.by.get('JHN')).toBe(1);
        expect(result.current.counts?.book.all).toBe(2);
        expect(result.current.total).toBe(2);
    });

    it('cada faceta cuenta con los OTROS filtros puestos, no con el suyo', () => {
        const { result } = renderHook(() => useSermonsListView(op));
        act(() => result.current.archive.setBook('RUT'));
        // El libro no se filtra a sí mismo: siguen las dos opciones.
        expect(result.current.counts?.book.by.get('JHN')).toBe(1);
        // Los años sí siguen al libro: con Rut no hay 2025.
        expect(result.current.counts?.year.by.get('2025')).toBeUndefined();
        expect(result.current.counts?.year.by.get('2024')).toBe(1);
        expect(result.current.total).toBe(2);
    });

    it('varias etiquetas afinan (Y): cada una cuenta lo que da AGREGARLA; tocarla de nuevo la quita', () => {
        const ambas = [...LISTA, s({ id: 'c', bibleReferences: ['Rut 2:1'], tags: ['amor', 'gracia'], createdAt: new Date(2024, 5, 1) })];
        const { result } = renderHook(() => useSermonsListView({ ...op, sermons: ambas }));
        act(() => result.current.archive.toggleTag('amor'));
        expect(result.current.groups).toHaveLength(2);
        // «gracia» con «amor» puesta: solo «c». La puesta cuenta lo que se ve.
        expect(result.current.counts?.tags.by.get('gracia')).toBe(1);
        expect(result.current.counts?.tags.by.get('amor')).toBe(2);
        act(() => result.current.archive.toggleTag('gracia'));
        expect(result.current.groups.map((g) => g.root.id)).toEqual(['c']);
        expect(result.current.archive.active).toBe(2);
        act(() => result.current.archive.toggleTag('amor'));
        expect(result.current.archive.tags).toEqual(['gracia']);
    });

    it('REVISIÓN: una etiqueta llamada «all» tiene su propio conteo (no pisa «Todos»)', () => {
        const { result } = renderHook(() => useSermonsListView({ ...op, sermons: [...LISTA, s({ id: 'x', tags: ['all'] })] }));
        expect(result.current.counts?.tags.by.get('all')).toBe(1);
        expect(result.current.counts?.tags.all).toBe(3);
    });

    it('en «Estudios en curso» no se cuentan facetas', () => {
        const { result } = renderHook(() => useSermonsListView(op));
        act(() => result.current.setTab('studies'));
        expect(result.current.counts).toBeUndefined();
    });

    it('«Limpiar» del panel no borra la búsqueda', () => {
        const { result } = renderHook(() => useSermonsListView(op));
        act(() => { result.current.setSearch('juan'); result.current.archive.setYear('2025'); result.current.archive.toggleTag('amor'); });
        act(() => result.current.clearPanelFilters());
        expect([result.current.search, result.current.archive.year, result.current.archive.tags]).toEqual(['juan', 'all', []]);
    });
});
