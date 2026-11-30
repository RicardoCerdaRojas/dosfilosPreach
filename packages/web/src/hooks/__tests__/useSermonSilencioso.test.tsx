import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const getSermon = vi.hoisted(() => vi.fn());
vi.mock('@dosfilos/application', () => ({ sermonService: { getSermon }, facultyService: {} }));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { useSermon } from '../use-sermons';

describe('useSermon — releer sin desmontar la página (fundador, 2026-11-30)', () => {
    beforeEach(() => getSermon.mockReset());

    it('REGRESIÓN: releer el mismo sermón no vuelve a «cargando» (compartir recargaba toda la página)', async () => {
        getSermon.mockResolvedValue({ id: 's1', isShared: false });
        const { result } = renderHook(() => useSermon('s1'));
        await waitFor(() => expect(result.current.loading).toBe(false));
        const estados: boolean[] = [];
        getSermon.mockResolvedValue({ id: 's1', isShared: true });
        let p: Promise<void> | undefined;
        act(() => { p = result.current.mutate(); });
        estados.push(result.current.loading);
        await act(async () => { await p; });
        expect(estados).toEqual([false]);
        expect(result.current.sermon).toEqual({ id: 's1', isShared: true });
    });

    it('otro sermón sí muestra «cargando»; una respuesta vieja no pisa la nueva', async () => {
        let soltarViejo: (v: unknown) => void = () => {};
        getSermon.mockImplementationOnce(() => new Promise((r) => { soltarViejo = r; }));
        const { result, rerender } = renderHook(({ id }) => useSermon(id), { initialProps: { id: 's1' } });
        expect(result.current.loading).toBe(true);
        getSermon.mockResolvedValueOnce({ id: 's2' });
        rerender({ id: 's2' });
        await waitFor(() => expect(result.current.sermon).toEqual({ id: 's2' }));
        await act(async () => { soltarViejo({ id: 's1' }); });
        expect(result.current.sermon).toEqual({ id: 's2' });
        expect(result.current.loading).toBe(false);
    });
});
