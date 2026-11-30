import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { saveSermonDraft, loadSermonDraft } from '@/lib/sermonDraftStore';

const cargado = {
    id: 's1', title: 'Título del sermón', content: 'Texto guardado.', status: 'draft', bibleReferences: [], tags: [],
    updatedAt: new Date('2026-11-30T10:00:00'), publish() { return this; },
};
const updateSermon = vi.fn();
let cambiar: ((v: object, dirty: boolean) => void) | undefined;
let enviar: ((d: object) => Promise<boolean>) | undefined;

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'es' } }) }));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'u1' } }) }));
vi.mock('@/hooks/use-sermons', () => ({
    useSermon: () => ({ sermon: cargado, loading: false, mutate: vi.fn() }),
    useUpdateSermon: () => ({ updateSermon, loading: false }),
}));
vi.mock('@/hooks/useSermonPublishFlow', () => ({ useSermonPublishFlow: () => ({ publish: vi.fn(), busy: false }) }));
vi.mock('@/components/sermons/SermonPublishDialogs', () => ({ SermonPublishDialogs: () => null }));
vi.mock('@/components/sermons/tutor/SermonTutorPanel', () => ({ SermonTutorPanel: () => null }));
vi.mock('react-resizable-panels', () => ({ useDefaultLayout: () => ({ defaultLayout: undefined, onLayoutChanged: vi.fn() }) }));
vi.mock('@/components/ui/resizable', () => ({ ResizablePanelGroup: () => null, ResizablePanel: () => null, ResizableHandle: () => null }));
vi.mock('@/components/sermons/sermon-form', () => ({
    SermonForm: (p: { defaultValues: { content: string }; restoredValues?: { content: string }; onValuesChange: typeof cambiar; onSubmit: typeof enviar }) => {
        cambiar = p.onValuesChange;
        enviar = p.onSubmit;
        return <p data-testid="texto">{(p.restoredValues ?? p.defaultValues).content}</p>;
    },
}));

import { SermonEditPage } from '../edit';

const abrir = () =>
    render(
        <MemoryRouter initialEntries={['/dashboard/sermons/s1/edit']}>
            <Routes><Route path="/dashboard/sermons/:id/edit" element={<SermonEditPage />} /></Routes>
        </MemoryRouter>,
    );
const valores = (content: string) => ({ title: cargado.title, content, bibleReferences: [], tags: [], category: null, authorName: null, status: 'draft' as const });

describe('editor — borrador local (fase 1)', () => {
    beforeEach(() => {
        localStorage.clear();
        vi.useFakeTimers({ shouldAdvanceTime: true });
        updateSermon.mockReset().mockImplementation(async (_id: string, d: object) => ({ ...cargado, ...d, updatedAt: new Date('2026-11-30T11:00:00') }));
    });
    afterEach(() => { cleanup(); vi.useRealTimers(); });

    it('lo escrito sin guardar queda en el navegador tras una pausa', () => {
        abrir();
        act(() => cambiar!(valores('Texto a medias.'), true));
        expect(loadSermonDraft('u1', 's1')).toBeNull();
        act(() => { vi.advanceTimersByTime(700); });
        expect(loadSermonDraft('u1', 's1')?.values.content).toBe('Texto a medias.');
    });

    it('REGRESIÓN: al volver, ofrece recuperarlo y lo muestra', () => {
        saveSermonDraft('u1', 's1', valores('Lo que escribí ayer.'), cargado.updatedAt);
        abrir();
        expect(screen.getByTestId('sermon-draft-banner')).toBeTruthy();
        expect(screen.getByTestId('texto').textContent).toBe('Texto guardado.');
        fireEvent.click(screen.getByText('draftBanner.recover'));
        expect(screen.queryByTestId('sermon-draft-banner')).toBeNull();
        expect(screen.getByTestId('texto').textContent).toBe('Lo que escribí ayer.');
    });

    it('mientras el pastor no decide, el formulario recién montado no lo borra', () => {
        saveSermonDraft('u1', 's1', valores('Lo que escribí ayer.'), cargado.updatedAt);
        abrir();
        act(() => cambiar!(valores('Texto guardado.'), false));
        act(() => { vi.advanceTimersByTime(700); });
        expect(loadSermonDraft('u1', 's1')?.values.content).toBe('Lo que escribí ayer.');
    });

    it('«Descartar» lo borra', () => {
        saveSermonDraft('u1', 's1', valores('Otra cosa.'), cargado.updatedAt);
        abrir();
        fireEvent.click(screen.getByText('draftBanner.discard'));
        expect(loadSermonDraft('u1', 's1')).toBeNull();
        expect(screen.getByTestId('texto').textContent).toBe('Texto guardado.');
    });

    it('igual a lo guardado: no se ofrece y se limpia', () => {
        saveSermonDraft('u1', 's1', valores('Texto guardado.'), cargado.updatedAt);
        abrir();
        expect(screen.queryByTestId('sermon-draft-banner')).toBeNull();
        expect(loadSermonDraft('u1', 's1')).toBeNull();
    });

    it('si el sermón se guardó en otro lado después, lo dice', () => {
        saveSermonDraft('u1', 's1', valores('Viejo.'), new Date('2026-11-29T10:00:00'));
        abrir();
        expect(screen.getByTestId('sermon-draft-banner').textContent).toContain('draftBanner.changedSince');
    });

    it('guardar bien borra el borrador', async () => {
        abrir();
        act(() => cambiar!(valores('Texto nuevo.'), true));
        act(() => { vi.advanceTimersByTime(700); });
        expect(loadSermonDraft('u1', 's1')).not.toBeNull();
        await act(async () => { await enviar!(valores('Texto nuevo.')); });
        expect(loadSermonDraft('u1', 's1')).toBeNull();
    });

    it('al cerrar la pestaña, lo último se escribe sin esperar la pausa', () => {
        abrir();
        act(() => cambiar!(valores('Última frase.'), true));
        act(() => { window.dispatchEvent(new Event('pagehide')); });
        expect(loadSermonDraft('u1', 's1')?.values.content).toBe('Última frase.');
    });
});
