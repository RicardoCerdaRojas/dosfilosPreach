import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ReactNode } from 'react';
import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const attempt = vi.fn();
const attemptPublish = vi.fn();
let onCleared: (id: string) => unknown = () => undefined;
let onPublishedGate: () => void = () => undefined;
const estado = { scanning: false, persisting: false, preparing: false, publishing: false };

vi.mock('../useSermonContraScan', () => ({
    useSermonContraScan: (o: { onCleared: (id: string) => unknown }) => {
        onCleared = o.onCleared;
        return { attempt, scanning: estado.scanning, persisting: estado.persisting };
    },
}));
vi.mock('../useSermonPublishGate', () => ({
    useSermonPublishGate: (o: { onPublished: () => void }) => {
        onPublishedGate = o.onPublished;
        return { attemptPublish, preparing: estado.preparing, publishing: estado.publishing };
    },
}));

import { useSermonPublishFlow } from '../useSermonPublishFlow';

const MANUSCRITO = '#### Proposición homilética\n\nEn Esdras 4:1-5 veremos dos formas de oposición.\n\n## I. Primero';

function montar(onPublished = vi.fn()) {
    const client = new QueryClient();
    const invalidar = vi.spyOn(client, 'invalidateQueries');
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const hook = renderHook(() => useSermonPublishFlow({ onPublished }), { wrapper });
    return { ...hook, invalidar, onPublished };
}

describe('useSermonPublishFlow — un solo camino para publicar', () => {
    beforeEach(() => {
        attempt.mockReset();
        attemptPublish.mockReset();
        Object.assign(estado, { scanning: false, persisting: false, preparing: false, publishing: false });
    });

    it('REGRESIÓN: sin tesis guardada busca con la proposición homilética, no con el título (fundador, 2026-11-29)', async () => {
        const { result } = montar();
        await act(async () => {
            await result.current.publish({ id: 's1', title: 'Esdras 4:1-5 — La oposición', content: MANUSCRITO });
        });
        expect(attempt).toHaveBeenCalledWith('s1', 'En Esdras 4:1-5 veremos dos formas de oposición.');
        expect(result.current.sermonId).toBe('s1');
    });

    it('al despejarse la revisión publica ESE sermón con su informe de citas', async () => {
        const informe = { verdicts: [], gateStatus: 'pass' } as never;
        const { result } = montar();
        await act(async () => {
            await result.current.publish({ id: 's1', title: 'T', content: '', fidelityReport: informe });
        });
        await act(async () => { await onCleared('s1'); });
        expect(attemptPublish).toHaveBeenCalledWith('s1', informe);
    });

    it('al publicar refresca la lista de sermones y avisa a la página', () => {
        const { invalidar, onPublished } = montar();
        act(() => onPublishedGate());
        expect(invalidar).toHaveBeenCalledWith({ queryKey: ['sermons'] });
        expect(onPublished).toHaveBeenCalledTimes(1);
    });

    it.each(['scanning', 'persisting', 'preparing', 'publishing'] as const)('ocupado mientras %s', (k) => {
        expect(montar().result.current.busy).toBe(false);
        estado[k] = true;
        expect(montar().result.current.busy).toBe(true);
    });
});
