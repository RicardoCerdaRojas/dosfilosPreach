import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const useSermon = vi.fn(() => ({ sermon: null, loading: true, mutate: vi.fn() }));
vi.mock('@/hooks/use-sermons', () => ({
    useSermon: (...a: unknown[]) => useSermon(...(a as [])),
    useDeleteSermon: () => ({ deleteSermon: vi.fn(), loading: false }),
    useSermonStatusAction: () => ({ run: vi.fn(), loading: false }),
    useInvalidateSermonList: () => vi.fn(),
    useSermons: () => ({ sermons: [], loading: false, error: null, refetch: vi.fn() }),
    useSermonSchedule: () => ({ save: vi.fn(), saving: false }),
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

describe('detalle del sermón — Compartir', () => {
    // La barra del detalle necesita un sermón completo y decenas de
    // dependencias; esta guarda fija el cableado del botón que se había perdido.
    it('REGRESIÓN: el botón Compartir abre el diálogo (no tenía acción; revisión 2026-11-30)', () => {
        const src = readFileSync(join(__dirname, '../detail.tsx'), 'utf8');
        const i = src.indexOf('<Share2');
        expect(i).toBeGreaterThan(0);
        const boton = src.slice(src.lastIndexOf('<Button', i), i);
        expect(boton).toContain('onClick={() => setShowShareDialog(true)}');
        expect(boton).toContain("aria-label={t('actions.share')}");
    });
});
