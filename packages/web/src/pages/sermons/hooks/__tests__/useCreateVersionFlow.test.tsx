import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@dosfilos/application', () => ({ sermonService: { createVersion: vi.fn().mockResolvedValue({ id: 'v2' }) } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('@/i18n', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { useCreateVersionFlow } from '../useCreateVersionFlow';

describe('nueva versión (revisión de la fase 4)', () => {
    it('REGRESIÓN: marca vieja la familia de versiones del detalle, no solo la lista', async () => {
        const qc = new QueryClient();
        const invalidar = vi.spyOn(qc, 'invalidateQueries');
        const onSuccess = vi.fn();
        const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
        const { result } = renderHook(() => useCreateVersionFlow(onSuccess), { wrapper });
        act(() => result.current.setSermonToVersion('r'));
        await act(() => result.current.confirmCreateVersion('Retiro'));
        expect(invalidar).toHaveBeenCalledWith({ queryKey: ['sermons'] });
        expect(invalidar).toHaveBeenCalledWith({ queryKey: ['sermon', 'family'] });
        // La familia se marca ANTES de abrir la versión nueva.
        expect(invalidar.mock.invocationCallOrder.at(-1)!).toBeLessThan(onSuccess.mock.invocationCallOrder[0]!);
    });
});
