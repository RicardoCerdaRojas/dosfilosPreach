import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

let enviar: ((d: object) => Promise<unknown>) | undefined;
const createSermon = vi.fn().mockRejectedValue(new Error('sin red'));
vi.mock('@dosfilos/application', () => ({ seriesService: { linkSermonToPericope: vi.fn() } }));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'u1' } }) }));
vi.mock('@/components/sermons/SermonPlanLinkDialog', () => ({ SermonPlanLinkDialog: () => null }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('@/hooks/use-sermons', () => ({ useCreateSermon: () => ({ createSermon, loading: false }) }));
vi.mock('@/components/sermons/sermon-form', () => ({
    SermonForm: (p: { onSubmit: typeof enviar }) => {
        enviar = p.onSubmit;
        return null;
    },
}));

import { SermonNewPage } from '../new';

describe('sermón nuevo', () => {
    it('REGRESIÓN: si crear falla, el formulario lo sabe (false) y no se sale', async () => {
        render(
            <MemoryRouter initialEntries={['/dashboard/sermons/new']}>
                <Routes>
                    <Route path="/dashboard/sermons/new" element={<SermonNewPage />} />
                    <Route path="/dashboard/sermons/:id" element={<p>DETALLE</p>} />
                </Routes>
            </MemoryRouter>,
        );
        let r: unknown;
        await act(async () => { r = await enviar!({ title: 'Un título', content: 'x', bibleReferences: [], tags: [], status: 'draft' }); });
        expect(r).toBe(false);
        expect(screen.queryByText('DETALLE')).toBeNull();
        void fireEvent;
    });
});
