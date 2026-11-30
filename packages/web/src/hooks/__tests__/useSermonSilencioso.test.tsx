import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const getSermon = vi.hoisted(() => vi.fn());
vi.mock('@dosfilos/application', () => ({ sermonService: { getSermon }, facultyService: {} }));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { useSermon } from '../use-sermons';

let qc: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

beforeEach(() => {
    getSermon.mockReset();
    qc = new QueryClient();
});

describe('useSermon — una sola lectura con caché (fase 2.3)', () => {
    it('REGRESIÓN: releer el mismo sermón no vuelve a «cargando» (compartir recargaba toda la página)', async () => {
        getSermon.mockResolvedValue({ id: 's1', isShared: false });
        const { result } = renderHook(() => useSermon('s1'), { wrapper });
        await waitFor(() => expect(result.current.loading).toBe(false));
        await waitFor(() => expect(qc.isFetching()).toBe(0));
        getSermon.mockResolvedValue({ id: 's1', isShared: true });
        let p: Promise<void> | undefined;
        act(() => { p = result.current.mutate(); });
        expect(result.current.loading).toBe(false);
        await act(async () => { await p; });
        await waitFor(() => expect(result.current.sermon).toEqual({ id: 's1', isShared: true }));
        expect(result.current.loading).toBe(false);
    });

    it('otro sermón sí muestra «cargando»; una respuesta vieja no pisa la nueva', async () => {
        let soltarViejo: (v: unknown) => void = () => {};
        getSermon.mockImplementationOnce(() => new Promise((r) => { soltarViejo = r; }));
        const { result, rerender } = renderHook(({ id }) => useSermon(id), { wrapper, initialProps: { id: 's1' } });
        expect(result.current.loading).toBe(true);
        getSermon.mockResolvedValueOnce({ id: 's2' });
        rerender({ id: 's2' });
        await waitFor(() => expect(result.current.sermon).toEqual({ id: 's2' }));
        await act(async () => { soltarViejo({ id: 's1' }); });
        expect(result.current.sermon).toEqual({ id: 's2' });
        expect(result.current.loading).toBe(false);
    });

    it('del detalle a predicar: muestra lo que hay al instante y lo relee por detrás', async () => {
        getSermon.mockResolvedValue({ id: 's1', title: 'v1' });
        const a = renderHook(() => useSermon('s1'), { wrapper });
        await waitFor(() => expect(a.result.current.sermon).toEqual({ id: 's1', title: 'v1' }));
        a.unmount();
        getSermon.mockResolvedValue({ id: 's1', title: 'v2' });
        const b = renderHook(() => useSermon('s1'), { wrapper });
        expect(b.result.current.loading).toBe(false);
        expect(b.result.current.sermon).toEqual({ id: 's1', title: 'v1' });
        await waitFor(() => expect(b.result.current.sermon).toEqual({ id: 's1', title: 'v2' }));
    });

    it('REGRESIÓN: el editor (fresh) NO arranca con la copia de la caché; espera la lectura nueva', async () => {
        getSermon.mockResolvedValue({ id: 's1', title: 'viejo' });
        const a = renderHook(() => useSermon('s1'), { wrapper });
        await waitFor(() => expect(a.result.current.sermon).not.toBeNull());
        a.unmount();
        let soltar: (v: unknown) => void = () => {};
        getSermon.mockImplementationOnce(() => new Promise((r) => { soltar = r; }));
        const ed = renderHook(() => useSermon('s1', { fresh: true }), { wrapper });
        expect(ed.result.current.loading).toBe(true);
        expect(ed.result.current.sermon).toBeNull();
        await act(async () => { soltar({ id: 's1', title: 'nuevo' }); });
        await waitFor(() => expect(ed.result.current.sermon).toEqual({ id: 's1', title: 'nuevo' }));
    });
});
