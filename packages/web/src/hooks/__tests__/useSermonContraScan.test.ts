import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const gate = { enabled: true };
const scan = vi.fn();
const toastError = vi.fn();
const toastLoading = vi.fn((_m: string) => 'aviso-1');
const toastDismiss = vi.fn();

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('sonner', () => ({
    toast: { error: (m: string) => toastError(m), success: vi.fn(), loading: (m: string) => toastLoading(m), dismiss: (id: string) => toastDismiss(id) },
}));
vi.mock('@dosfilos/application', () => ({ sermonService: { recordContraScan: vi.fn() } }));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'u1' } }) }));
vi.mock('../usePastoralFidelityGate', () => ({ useContraScanGate: () => gate }));
// El hook real DESESTRUCTURA: `const { scan } = useFindDissentingChunks()`.
vi.mock('../useFindDissentingChunks', () => ({ useFindDissentingChunks: () => ({ scan, loading: false }) }));

import { useSermonContraScan } from '../useSermonContraScan';

describe('useSermonContraScan — un fallo del escaneo NO puede terminar en silencio', () => {
    beforeEach(() => {
        gate.enabled = true;
        scan.mockReset();
        toastError.mockReset();
        toastLoading.mockClear();
        toastDismiss.mockReset();
    });

    it('si el escaneo falla, AVISA y deja seguir publicando', async () => {
        // El bug: `try` con `finally` pero sin `catch`. La excepción subía a
        // `handlePublish` —que tampoco captura— y moría como promesa rechazada.
        // El spinner se apagaba y no pasaba nada: ni aviso, ni modal, ni
        // publicación. El pastor no sabía si su sermón se había publicado.
        scan.mockRejectedValue(new Error('callable timeout'));
        const onCleared = vi.fn();
        const { result } = renderHook(() => useSermonContraScan({ onCleared }));

        await act(async () => {
            await result.current.attempt('s1', 'idea central');
        });

        expect(toastError).toHaveBeenCalledWith('contraScan.toast.scanFailed');
        // Se avisa y se SIGUE: castigar al pastor por una falla de
        // infraestructura nuestra sería el trato equivocado.
        expect(onCleared).toHaveBeenCalledWith('s1');
        expect(result.current.scanning).toBe(false);
    });

    it('con el flag apagado pasa directo, sin escanear', async () => {
        gate.enabled = false;
        const onCleared = vi.fn();
        const { result } = renderHook(() => useSermonContraScan({ onCleared }));
        await act(async () => {
            await result.current.attempt('s1', 'idea');
        });

        expect(scan).not.toHaveBeenCalled();
        expect(onCleared).toHaveBeenCalledWith('s1');
    });

    it('camino feliz: abre el modal y NO publica todavía', async () => {
        scan.mockResolvedValue([]);
        const onCleared = vi.fn();
        const { result } = renderHook(() => useSermonContraScan({ onCleared }));
        await act(async () => {
            await result.current.attempt('s1', 'idea');
        });

        expect(result.current.modalOpen).toBe(true);
        expect(onCleared).not.toHaveBeenCalled();
        expect(toastError).not.toHaveBeenCalled();
    });

    it('REGRESIÓN: mientras busca se VE un aviso, y se cierra al abrir la revisión (fundador, 2026-11-29)', async () => {
        // La búsqueda tarda más de 8 s con el servidor en frío y el menú ya se
        // cerró: sin aviso, «Publicar» parecía no hacer nada.
        let terminar!: (v: unknown[]) => void;
        scan.mockReturnValue(new Promise((r) => { terminar = r; }));
        const { result } = renderHook(() => useSermonContraScan({ onCleared: vi.fn() }));

        let enCurso!: Promise<void>;
        act(() => { enCurso = result.current.attempt('s1', 'idea'); });
        expect(toastLoading).toHaveBeenCalledWith('contraScan.toast.scanning');
        expect(toastDismiss).not.toHaveBeenCalled();
        expect(result.current.scanning).toBe(true);

        await act(async () => { terminar([]); await enCurso; });
        expect(toastDismiss).toHaveBeenCalledWith('aviso-1');
        expect(result.current.modalOpen).toBe(true);
    });

    it('el aviso también se cierra si la búsqueda falla, antes del error', async () => {
        scan.mockRejectedValue(new Error('x'));
        const { result } = renderHook(() => useSermonContraScan({ onCleared: vi.fn() }));
        await act(async () => { await result.current.attempt('s1', 'idea'); });
        expect(toastDismiss).toHaveBeenCalledWith('aviso-1');
        expect(toastDismiss.mock.invocationCallOrder[0]!).toBeLessThan(toastError.mock.invocationCallOrder[0]!);
    });

    it('un segundo «Publicar» mientras busca no lanza otra búsqueda', async () => {
        let terminar!: (v: unknown[]) => void;
        scan.mockReturnValue(new Promise((r) => { terminar = r; }));
        const { result } = renderHook(() => useSermonContraScan({ onCleared: vi.fn() }));

        let primera!: Promise<void>;
        act(() => { primera = result.current.attempt('s1', 'idea'); });
        await act(async () => { await result.current.attempt('s1', 'idea'); });
        expect(scan).toHaveBeenCalledTimes(1);
        expect(toastLoading).toHaveBeenCalledTimes(1);

        await act(async () => { terminar([]); await primera; });
        // Terminada la primera, se puede volver a intentar.
        scan.mockResolvedValue([]);
        await act(async () => { await result.current.attempt('s1', 'idea'); });
        expect(scan).toHaveBeenCalledTimes(2);
    });

    it('con el flag apagado no muestra el aviso de búsqueda', async () => {
        gate.enabled = false;
        const { result } = renderHook(() => useSermonContraScan({ onCleared: vi.fn() }));
        await act(async () => { await result.current.attempt('s1', 'idea'); });
        expect(toastLoading).not.toHaveBeenCalled();
    });
});
