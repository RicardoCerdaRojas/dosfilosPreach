import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { vistaDeCuenta } from '@dosfilos/domain';

/** Mis Recursos vacío en el acceso esencial no invita a un tutor en pausa (2026-12-14). */

vi.mock('@/i18n', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'es' } }) }));
let cuenta: Record<string, unknown> = {};
vi.mock('@/hooks/useSubscription', () => ({ useSubscription: () => ({ vista: vistaDeCuenta(cuenta, new Date()), subscription: null }) }));
vi.mock('@/hooks/faculty', () => ({
    useUserExtractions: () => ({ extractions: [], isLoading: false }),
    useExtraction: () => ({ extraction: null }),
    useExtractionMutations: () => ({}),
}));
vi.mock('@/hooks/faculty/useFacultyProjects', () => ({ useFacultyProjects: () => ({ projects: [] }) }));
vi.mock('@/hooks/useConfirm', () => ({ useConfirm: () => ({ confirm: async () => true, confirmDialog: null }) }));
vi.mock('@/components/faculty/FacultyExtractionsList', () => ({ FacultyExtractionsList: () => null }));
vi.mock('@/components/faculty/FacultyDocumentEditor', () => ({ FacultyDocumentEditor: () => null }));
vi.mock('@/components/faculty/ExtractionFilters', () => ({ ExtractionFilters: () => null, filterExtractions: (x: unknown[]) => x }));
vi.mock('@/components/faculty/EmailExtractionDialog', () => ({ EmailExtractionDialog: () => null }));
vi.mock('@/components/faculty/PublishToWordpressDialog', () => ({ PublishToWordpressDialog: () => null }));
vi.mock('../hooks/useMarkdownAutosave', () => ({ useMarkdownAutosave: () => ({}) }));

const { FacultyLibraryPage } = await import('../library');

const pantalla = () => render(
    <MemoryRouter initialEntries={['/dashboard/faculty/library']}>
        <Routes>
            <Route path="/dashboard/faculty/library" element={<FacultyLibraryPage />} />
            <Route path="/dashboard/subscription" element={<p>planes</p>} />
            <Route path="/dashboard/faculty" element={<p>tutores</p>} />
        </Routes>
    </MemoryRouter>,
);

describe('Mis Recursos vacío', () => {
    it('en el acceso esencial lleva a elegir plan', () => {
        cuenta = { trial: { fin: new Date(Date.now() - 864e5) } };
        pantalla();
        expect(screen.getByText('library.empty.bodyEsencial')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /library.empty.ctaEsencial/ }));
        expect(screen.getByText('planes')).toBeTruthy();
    });

    it('con un plan, invita a una sesión con un tutor', () => {
        cuenta = { subscription: { planId: 'pro', status: 'active', id: 'sub_1', currentPeriodEnd: new Date(Date.now() + 9 * 864e5) } };
        pantalla();
        expect(screen.getByText('library.empty.body')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /library.empty.cta$/ }));
        expect(screen.getByText('tutores')).toBeTruthy();
    });
});
