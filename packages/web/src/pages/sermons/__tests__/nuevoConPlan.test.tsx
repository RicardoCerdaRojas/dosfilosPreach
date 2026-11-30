import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

/** D6: un sermón escrito fuera de Preach se asocia a la perícopa al crearlo. */
const m = vi.hoisted(() => ({ link: vi.fn(), create: vi.fn(), warning: vi.fn() }));
let enviar: ((d: object) => Promise<unknown>) | undefined;
let headerActions: React.ReactNode;
vi.mock('@dosfilos/application', () => ({ seriesService: { linkSermonToPericope: m.link } }));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'u1' } }) }));
vi.mock('sonner', () => ({ toast: { warning: m.warning } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('@/hooks/use-sermons', () => ({ useCreateSermon: () => ({ createSermon: m.create, loading: false }) }));
vi.mock('@/components/sermons/SermonPlanLinkDialog', () => ({
    SermonPlanLinkDialog: (p: { open: boolean; sermonId: string | null; onDone: (c: object) => void }) =>
        p.open ? <button onClick={() => p.onDone({ seriesId: 'S', plannedSermonId: 'p2', label: 'Jonás · Semana 2' })}>ELEGIR {String(p.sermonId)}</button> : null,
}));
vi.mock('@/components/sermons/sermon-form', () => ({
    SermonForm: (p: { onSubmit: typeof enviar; headerActions: React.ReactNode }) => {
        enviar = p.onSubmit;
        headerActions = p.headerActions;
        return <div>{p.headerActions}</div>;
    },
}));

import { SermonNewPage } from '../new';

function abrir() {
    render(
        <MemoryRouter initialEntries={['/dashboard/sermons/new']}>
            <Routes>
                <Route path="/dashboard/sermons/new" element={<SermonNewPage />} />
                <Route path="/dashboard/sermons/:id" element={<p>DETALLE</p>} />
            </Routes>
        </MemoryRouter>,
    );
}
const datos = { title: 'Un título', content: 'x', bibleReferences: [], tags: [], status: 'draft' };

beforeEach(() => {
    Object.values(m).forEach((f) => f.mockReset());
    m.create.mockResolvedValue({ id: 'nuevo' });
});

describe('sermón nuevo asociado a un plan (D6)', () => {
    it('elige la perícopa sin sermón todavía y la asocia DESPUÉS de crear', async () => {
        abrir();
        fireEvent.click(screen.getByTestId('new-sermon-plan-pick'));
        fireEvent.click(screen.getByText('ELEGIR null'));
        expect(screen.getByTestId('new-sermon-plan-choice').textContent).toContain('Jonás · Semana 2');
        await act(async () => { await enviar!(datos); });
        expect(m.link).toHaveBeenCalledWith('S', 'p2', 'nuevo');
        expect(m.create.mock.invocationCallOrder[0]!).toBeLessThan(m.link.mock.invocationCallOrder[0]!);
        expect(screen.getByText('DETALLE')).toBeTruthy();
    });

    it('si asociar falla, el sermón ya existe: avisa y abre el sermón igual', async () => {
        m.link.mockRejectedValue(new Error('x'));
        abrir();
        fireEvent.click(screen.getByTestId('new-sermon-plan-pick'));
        fireEvent.click(screen.getByText('ELEGIR null'));
        let r: unknown;
        await act(async () => { r = await enviar!(datos); });
        expect(r).toBe(true);
        expect(m.warning).toHaveBeenCalledWith('planLink.linkAfterCreateFailed');
        expect(screen.getByText('DETALLE')).toBeTruthy();
    });

    it('sin elegir plan no asocia nada', async () => {
        abrir();
        await act(async () => { await enviar!(datos); });
        expect(m.link).not.toHaveBeenCalled();
        void headerActions;
    });
});
