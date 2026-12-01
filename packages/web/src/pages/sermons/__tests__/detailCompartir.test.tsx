import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const useSermon = vi.fn(() => ({ sermon: null, loading: true, mutate: vi.fn() }));
vi.mock('@/hooks/use-sermons', () => ({
    useSermon: (...a: unknown[]) => useSermon(...(a as [])),
    useDeleteSermon: () => ({ deleteSermon: vi.fn(), loading: false }),
    useSermonStatusAction: () => ({ run: vi.fn(), loading: false }),
    useInvalidateSermonList: () => vi.fn(),
    useSermonFamily: () => ({ family: null, loading: false }),
    useSermonSchedule: () => ({ save: vi.fn(), saving: false }),
    useSermonPassage: () => ({ save: vi.fn(), saving: false }),
    useSermonQuickEdits: () => ({ saving: false, setSeries: vi.fn(), setOccasion: vi.fn() }),
}));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'u1' } }) }));
vi.mock('@/hooks/useSermonPublishFlow', () => ({ useSermonPublishFlow: () => ({ busy: false, publish: vi.fn() }) }));
vi.mock('@/components/sermons/SermonAnnotator', () => ({ SermonAnnotator: () => null }));
vi.mock('@dosfilos/application', () => ({ exportService: {}, sermonService: {}, seriesService: {} }));
vi.mock('@/components/ui/sidebar', () => ({ useSidebar: () => ({ setOpen: vi.fn(), open: true }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'es' } }) }));

import { SermonDetailPage } from '../detail';

function abrir(ruta: string) {
    render(
        <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[ruta]}>
            <Routes>
                <Route path="/dashboard/sermons" element={<p>LISTA</p>} />
                <Route path="/dashboard/sermons/:id" element={<SermonDetailPage />} />
            </Routes>
        </MemoryRouter>
        </QueryClientProvider>,
    );
}

describe('detalle del sermón — guardián de la ruta', () => {
    it('el marcador «:id» vuelve a la lista sin montar el detalle', () => {
        useSermon.mockClear();
        abrir('/dashboard/sermons/:id');
        expect(screen.getByText('LISTA')).toBeTruthy();
        expect(useSermon).not.toHaveBeenCalled();
    });

    it('un id real monta el detalle y lo pide', () => {
        useSermon.mockClear();
        abrir('/dashboard/sermons/abc');
        expect(screen.queryByText('LISTA')).toBeNull();
        expect(useSermon).toHaveBeenCalledWith('abc');
    });
});
