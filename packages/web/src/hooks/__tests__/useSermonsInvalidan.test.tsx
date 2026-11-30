import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

vi.mock('@dosfilos/application', () => ({
    sermonService: {
        deleteSermon: vi.fn().mockResolvedValue(undefined),
        changeSermonStatus: vi.fn().mockResolvedValue({ id: 's1' }),
        updateSermon: vi.fn().mockResolvedValue({ id: 's1' }),
        createSermon: vi.fn().mockResolvedValue({ id: 's1' }),
    },
    facultyService: { orphanExtractionsBySermon: { execute: vi.fn().mockResolvedValue(undefined) } },
}));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'u1', displayName: 'R' } }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { useArchiveSermon, useCreateSermon, useDeleteSermon, useUpdateSermon } from '../use-sermons';

let qc: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

describe('las acciones sobre un sermón marcan vieja la lista (revisión 2026-11-30)', () => {
    beforeEach(() => {
        qc = new QueryClient();
        vi.spyOn(qc, 'invalidateQueries');
    });

    it.each([
        ['borrar', () => useDeleteSermon(), (h: any) => h.deleteSermon('s1')],
        ['archivar', () => useArchiveSermon(), (h: any) => h.archiveSermon('s1')],
        ['editar', () => useUpdateSermon(), (h: any) => h.updateSermon('s1', { title: 'Otro título' })],
        ['crear', () => useCreateSermon(), (h: any) => h.createSermon({ title: 'Un título', content: 'x' })],
    ])('REGRESIÓN: %s invalida [\'sermons\']', async (_n, hook, run) => {
        const { result } = renderHook(hook as any, { wrapper });
        await act(async () => { await run(result.current); });
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['sermons'] });
    });
});
