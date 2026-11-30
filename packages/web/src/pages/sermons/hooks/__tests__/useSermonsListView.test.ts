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
