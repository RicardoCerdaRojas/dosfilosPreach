import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { saveSermonDraft, loadSermonDraft } from '@/lib/sermonDraftStore';

const cargado = {
    id: 's1', title: 'Título del sermón', content: 'Texto guardado.', status: 'draft', bibleReferences: [], tags: [],
    updatedAt: new Date('2026-11-30T10:00:00'), publish() { return this; },
};
const updateSermon = vi.fn();
const cambiarEstado = vi.fn();
let cambiar: ((v: object, dirty: boolean) => void) | undefined;
let enviar: ((d: object) => Promise<boolean>) | undefined;

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'es' } }) }));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'u1' } }) }));
vi.mock('@/hooks/use-sermons', () => ({
    useSermon: () => ({ sermon: cargado, loading: false, mutate: vi.fn() }),
    useUpdateSermon: () => ({ updateSermon, loading: false }),
    useSermonStatusAction: () => ({ run: cambiarEstado, loading: false }),
    useSermonSchedule: () => ({ save: vi.fn(), saving: false }),
}));
vi.mock('@/hooks/useSermonPublishFlow', () => ({ useSermonPublishFlow: () => ({ publish: vi.fn(), busy: false }) }));
vi.mock('@/components/sermons/SermonPublishDialogs', () => ({ SermonPublishDialogs: () => null }));
vi.mock('@/components/sermons/tutor/SermonTutorPanel', () => ({ SermonTutorPanel: () => null }));
vi.mock('react-resizable-panels', () => ({ useDefaultLayout: () => ({ defaultLayout: undefined, onLayoutChanged: vi.fn() }) }));
vi.mock('@/components/ui/resizable', () => ({ ResizablePanelGroup: () => null, ResizablePanel: () => null, ResizableHandle: () => null }));
vi.mock('@/components/sermons/sermon-form', () => ({
    SermonForm: (p: { defaultValues: { content: string }; restoredValues?: { content: string; status?: string }; onValuesChange: typeof cambiar; onSubmit: typeof enviar }) => {
        cambiar = p.onValuesChange;
        enviar = p.onSubmit;
        return (
            <>
                <p data-testid="texto">{(p.restoredValues ?? p.defaultValues).content}</p>
                <p data-testid="estado-recuperado">{(p.restoredValues as { status?: string } | undefined)?.status ?? ''}</p>
            </>
        );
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

    it('REGRESIÓN (fase 2): lo recuperado trae el texto, no el estado viejo (no despublica)', () => {
        saveSermonDraft('u1', 's1', { ...valores('Lo que escribí ayer.'), status: 'archived' }, cargado.updatedAt);
        abrir();
        fireEvent.click(screen.getByText('draftBanner.recover'));
        expect(screen.getByTestId('texto').textContent).toBe('Lo que escribí ayer.');
        expect(screen.getByTestId('estado-recuperado').textContent).toBe(cargado.status);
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

    it('REGRESIÓN: mientras la franja espera, el editor no se puede tocar (ignorarla dejaba a «Recuperar» pisando lo nuevo)', () => {
        saveSermonDraft('u1', 's1', valores('Viejo borrador.'), cargado.updatedAt);
        abrir();
        const zona = screen.getByTestId('texto').closest('[inert]');
        expect(zona).not.toBeNull();
        // La franja queda fuera de la zona quieta.
        expect(screen.getByTestId('sermon-draft-banner').closest('[inert]')).toBeNull();
        fireEvent.click(screen.getByText('draftBanner.discard'));
        expect(screen.getByTestId('texto').closest('[inert]')).toBeNull();
    });

    it('REGRESIÓN: lo escrito MIENTRAS se guardaba queda en el borrador', async () => {
        abrir();
        act(() => cambiar!(valores('Texto nuevo.'), true));
        let pend: Promise<boolean> | undefined;
        updateSermon.mockImplementationOnce(async (_id: string, d: object) => {
            // El pastor siguió escribiendo durante el guardado.
            act(() => cambiar!(valores('Texto nuevo. Y una frase más.'), true));
            return { ...cargado, ...d, updatedAt: new Date('2026-11-30T11:00:00') };
        });
        await act(async () => { pend = enviar!(valores('Texto nuevo.')); await pend; });
        expect(loadSermonDraft('u1', 's1')?.values.content).toBe('Texto nuevo. Y una frase más.');
    });

    it('un borrador igual a lo guardado no se ofrece aunque el autor guardado sea el «Pastor» de relleno', () => {
        const pastor = Object.assign(cargado, { authorName: 'Pastor' });
        saveSermonDraft('u1', 's1', valores('Texto guardado.'), pastor.updatedAt);
        abrir();
        expect(screen.queryByTestId('sermon-draft-banner')).toBeNull();
        delete (cargado as { authorName?: string }).authorName;
    });

    it('REGRESIÓN: un borrador recuperado se guarda contra lo que había cuando se escribió (si el sermón cambió después, choca en vez de pisar)', async () => {
        const base = { title: cargado.title, content: 'Versión de cuando escribí.', bibleReferences: [], tags: [], category: null, authorName: null, status: 'draft' };
        saveSermonDraft('u1', 's1', valores('Lo mío.'), new Date('2026-11-29T10:00:00'), Date.now(), { base });
        abrir();
        fireEvent.click(screen.getByText('draftBanner.recover'));
        await act(async () => { await enviar!(valores('Lo mío.')); });
        expect(updateSermon.mock.calls[0]![2]).toEqual({ expected: expect.objectContaining({ content: 'Versión de cuando escribí.' }), force: undefined });
    });
});
