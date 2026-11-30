import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

/**
 * Elegir «Publicado» en Detalles del editor es PUBLICAR: pasa por la misma
 * revisión que el botón «Publicar». Antes escribía el estado directo, sin
 * revisión y sin fecha de publicación (fundador, 2026-11-29).
 */

const updateSermon = vi.fn();
const cambiarEstado = vi.fn();
const publish = vi.fn();
const mutate = vi.fn();
let onPublished: () => void = () => undefined;
let montajes = 0;
let ocupado = false;
const cargado = { id: 's1', title: 'Título del sermón', content: 'Texto', status: 'draft', bibleReferences: [], tags: [], updatedAt: new Date('2026-11-30T10:00:00') };

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'es' } }) }));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'u1' } }) }));
vi.mock('@/hooks/use-sermons', () => ({
    useSermon: () => ({ sermon: cargado, loading: false, mutate }),
    useUpdateSermon: () => ({ updateSermon, loading: false }),
    useSermonStatusAction: () => ({ run: cambiarEstado, loading: false }),
    useSermonSchedule: () => ({ save: vi.fn(), saving: false }),
}));
vi.mock('@/hooks/useSermonPublishFlow', () => ({
    useSermonPublishFlow: (o: { onPublished: () => void }) => {
        onPublished = o.onPublished;
        return { publish, busy: ocupado };
    },
}));
vi.mock('@/components/sermons/SermonPublishDialogs', () => ({ SermonPublishDialogs: () => null }));
vi.mock('@/components/sermons/tutor/SermonTutorPanel', () => ({ SermonTutorPanel: () => null }));
vi.mock('react-resizable-panels', () => ({ useDefaultLayout: () => ({ defaultLayout: undefined, onLayoutChanged: vi.fn() }) }));
vi.mock('@/components/ui/resizable', () => ({ ResizablePanelGroup: () => null, ResizablePanel: () => null, ResizableHandle: () => null }));
// El formulario real arrastra el editor enriquecido; acá basta con lo que envía.
vi.mock('@/components/sermons/sermon-form', async () => {
    const React = await import('react');
    return {
        SermonForm: ({ defaultValues, onSubmit }: { defaultValues: { status: string; title: string }; onSubmit: (d: object) => void }) => {
            React.useEffect(() => { montajes++; }, []);
            return (
                <div>
                    <span data-testid="estado">{defaultValues.status}</span>
                    <button onClick={() => onSubmit({ ...defaultValues, title: 'Nuevo título', status: 'published' })}>publicar</button>
                    <button onClick={() => onSubmit({ ...defaultValues, title: 'Nuevo título', status: 'archived' })}>archivar</button>
                </div>
            );
        },
    };
});

import { SermonEditPage } from '../edit';

function abrir() {
    render(
        <MemoryRouter initialEntries={['/dashboard/sermons/s1/edit']}>
            <Routes><Route path="/dashboard/sermons/:id/edit" element={<SermonEditPage />} /></Routes>
        </MemoryRouter>,
    );
}

describe('editor — «Publicado» pasa por la revisión', () => {
    beforeEach(() => {
        montajes = 0;
        ocupado = false;
        cargado.status = 'draft';
        updateSermon.mockReset().mockImplementation(async (_id: string, d: object) => {
            const e = { ...cargado, ...d };
            return { ...e, publish: () => ({ ...e, status: 'published' }) };
        });
        publish.mockReset();
        mutate.mockReset();
        cambiarEstado.mockReset();
    });
    afterEach(cleanup);

    it('guarda los cambios con el estado de antes y lanza la revisión con lo guardado', async () => {
        abrir();
        await act(async () => { fireEvent.click(screen.getByText('publicar')); });

        expect(updateSermon).toHaveBeenCalledWith('s1', expect.objectContaining({ title: 'Nuevo título', status: 'draft' }), { expected: expect.objectContaining({ title: 'Título del sermón' }) });
        expect(publish).toHaveBeenCalledWith(expect.objectContaining({ id: 's1', title: 'Nuevo título', status: 'draft' }));
        expect(updateSermon.mock.invocationCallOrder[0]!).toBeLessThan(publish.mock.invocationCallOrder[0]!);
    });

    it('el formulario se vuelve a montar con lo guardado: si cancela, no dice «Publicado»', async () => {
        abrir();
        expect(montajes).toBe(1);
        await act(async () => { fireEvent.click(screen.getByText('publicar')); });
        expect(montajes).toBe(2);
        expect(screen.getByTestId('estado').textContent).toBe('draft');
    });

    it('publicado: el formulario muestra lo guardado ya publicado, sin volver a leer (revisión adversarial)', async () => {
        abrir();
        await act(async () => { fireEvent.click(screen.getByText('publicar')); });
        act(() => onPublished());
        expect(screen.getByTestId('estado').textContent).toBe('published');
        expect(montajes).toBe(3);
        expect(mutate).not.toHaveBeenCalled();
    });

    it('mientras la revisión trabaja, el formulario no se puede tocar', () => {
        ocupado = true;
        abrir();
        const caja = screen.getByTestId('estado').closest('[aria-busy]')!;
        expect(caja.getAttribute('aria-busy')).toBe('true');
        expect(caja.hasAttribute('inert')).toBe(true);
        cleanup();
        ocupado = false;
        abrir();
        expect(screen.getByTestId('estado').closest('[aria-busy]')!.hasAttribute('inert')).toBe(false);
    });

    it('archivar: guarda el texto con el estado de antes y después pide la acción, sin revisión', async () => {
        cambiarEstado.mockReset().mockResolvedValue({ ...cargado, status: 'archived', updatedAt: new Date() });
        abrir();
        await act(async () => { fireEvent.click(screen.getByText('archivar')); });
        expect(updateSermon).toHaveBeenCalledWith('s1', expect.objectContaining({ title: 'Nuevo título', status: 'draft' }), { expected: expect.objectContaining({ title: 'Título del sermón' }) });
        expect(cambiarEstado).toHaveBeenCalledWith('s1', 'archive');
        expect(updateSermon.mock.invocationCallOrder[0]!).toBeLessThan(cambiarEstado.mock.invocationCallOrder[0]!);
        expect(publish).not.toHaveBeenCalled();
        expect(screen.getByTestId('estado').textContent).toBe('archived');
    });

    it('si la acción falla, el texto queda guardado y el selector vuelve al estado guardado', async () => {
        cambiarEstado.mockReset().mockRejectedValue(new Error('x'));
        abrir();
        await act(async () => { fireEvent.click(screen.getByText('archivar')); });
        expect(updateSermon).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('estado').textContent).toBe('draft');
        expect(montajes).toBe(2);
    });

    it('un sermón ya publicado se guarda directo', async () => {
        cargado.status = 'published';
        abrir();
        await act(async () => { fireEvent.click(screen.getByText('publicar')); });
        expect(updateSermon).toHaveBeenCalledWith('s1', expect.objectContaining({ status: 'published' }), { expected: expect.objectContaining({ title: 'Título del sermón' }) });
        expect(publish).not.toHaveBeenCalled();
        expect(cambiarEstado).not.toHaveBeenCalled();
    });

    it('si guardar falla, no publica', async () => {
        updateSermon.mockRejectedValue(new Error('x'));
        abrir();
        await act(async () => { fireEvent.click(screen.getByText('publicar')); });
        expect(publish).not.toHaveBeenCalled();
    });
});
