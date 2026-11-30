import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SermonEditConflictError } from '@dosfilos/domain';
import { loadSermonDraft } from '@/lib/sermonDraftStore';

const cargado = {
    id: 's1', title: 'Título del sermón', content: 'Texto mío al abrir.', status: 'draft', bibleReferences: [], tags: [],
    updatedAt: new Date('2026-11-30T10:00:00'), publish() { return this; },
};
const otra = { ...cargado, content: 'Texto de la tablet.', status: 'published', updatedAt: new Date('2026-11-30T10:30:00') };
const updateSermon = vi.fn();
const cambiarEstado = vi.fn();
let enviar: ((d: object) => Promise<boolean>) | undefined;
let montajes = 0;

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: { fields?: string }) => (o?.fields ? `${k}|${o.fields}` : k), i18n: { language: 'es' } }) }));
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
vi.mock('@/components/sermons/sermon-form', async () => {
    const React = await import('react');
    return {
        SermonForm: (p: { defaultValues: { content: string; status: string }; onSubmit: typeof enviar }) => {
            React.useEffect(() => { montajes++; }, []);
            enviar = p.onSubmit;
            return <p data-testid="texto">{p.defaultValues.content}|{p.defaultValues.status}</p>;
        },
    };
});

import { SermonEditPage } from '../edit';

const mio = { title: cargado.title, content: 'Lo que escribí aquí.', bibleReferences: [], tags: [], category: null, authorName: null, status: 'draft' as const };
const abrir = () =>
    render(
        <MemoryRouter initialEntries={['/dashboard/sermons/s1/edit']}>
            <Routes><Route path="/dashboard/sermons/:id/edit" element={<SermonEditPage />} /></Routes>
        </MemoryRouter>,
    );

describe('editor — otra versión guardada en otro lado (fase 1)', () => {
    beforeEach(() => {
        localStorage.clear();
        montajes = 0;
        updateSermon.mockReset().mockImplementation(async (_id: string, _d: object, opts?: { expected?: unknown }) => {
            if (opts?.expected && !(opts as { force?: boolean }).force) throw new SermonEditConflictError(['content', 'status'], otra);
            return { ...cargado, ...mio, updatedAt: new Date('2026-11-30T11:00:00') };
        });
    });
    afterEach(cleanup);

    it('REGRESIÓN: guardar manda lo que había al abrir y, si chocó, pregunta y no guarda', async () => {
        abrir();
        let ok: boolean | undefined;
        await act(async () => { ok = await enviar!(mio); });
        expect(ok).toBe(false);
        expect(updateSermon.mock.calls[0]![2]).toEqual({ expected: expect.objectContaining({ content: 'Texto mío al abrir.', status: 'draft' }) });
        expect(screen.getByTestId('sermon-conflict-dialog').textContent).toContain('conflict.fields.content, conflict.fields.status');
    });

    it('«Guardar lo mío igual» fuerza, pero sigue mandando lo abierto (solo pisa lo que el pastor cambió)', async () => {
        abrir();
        await act(async () => { await enviar!(mio); });
        await act(async () => { fireEvent.click(screen.getByText('conflict.keepMine')); });
        expect(updateSermon).toHaveBeenCalledTimes(2);
        expect(updateSermon.mock.calls[1]![2]).toEqual({ expected: expect.objectContaining({ content: 'Texto mío al abrir.' }), force: true });
        expect(screen.queryByTestId('sermon-conflict-dialog')).toBeNull();
    });

    it('«Ver la otra versión» la muestra y deja lo mío para recuperar', async () => {
        abrir();
        await act(async () => { await enviar!(mio); });
        const antes = montajes;
        act(() => { fireEvent.click(screen.getByText('conflict.showTheirs')); });
        expect(montajes).toBe(antes + 1);
        expect(screen.getByTestId('texto').textContent).toBe('Texto de la tablet.|published');
        expect(loadSermonDraft('u1', 's1')?.values.content).toBe('Lo que escribí aquí.');
        expect(screen.getByTestId('sermon-draft-banner')).toBeTruthy();
    });

    it('«Seguir editando» cierra sin tocar nada', async () => {
        abrir();
        await act(async () => { await enviar!(mio); });
        act(() => { fireEvent.click(screen.getByText('conflict.keepEditing')); });
        expect(screen.queryByTestId('sermon-conflict-dialog')).toBeNull();
        expect(updateSermon).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('texto').textContent).toBe('Texto mío al abrir.|draft');
    });

    it('REGRESIÓN: lo mío recuperado tras ver la otra versión se guarda contra ESA versión (sin conflicto falso)', async () => {
        abrir();
        await act(async () => { await enviar!(mio); });
        act(() => { fireEvent.click(screen.getByText('conflict.showTheirs')); });
        act(() => { fireEvent.click(screen.getByText('draftBanner.recover')); });
        updateSermon.mockClear().mockResolvedValue({ ...otra, ...mio, status: 'published' });
        // Lo recuperado trae el texto, no el estado: el formulario muestra el
        // estado guardado (publicado), y eso es lo que envía.
        await act(async () => { await enviar!({ ...mio, status: 'published' }); });
        expect(updateSermon.mock.calls[0]![2]).toEqual({ expected: expect.objectContaining({ content: 'Texto de la tablet.', status: 'published' }), force: undefined });
    });
});
