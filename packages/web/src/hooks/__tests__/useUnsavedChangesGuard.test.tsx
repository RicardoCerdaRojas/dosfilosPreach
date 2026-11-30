import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { useUnsavedChangesGuard } from '../useUnsavedChangesGuard';

const alClicDelLink = vi.fn();

function Editor({ dirty, onSave, onBack }: { dirty: boolean; onSave?: () => Promise<boolean>; onBack?: () => void }) {
    const { confirmLeave, dialog } = useUnsavedChangesGuard(dirty, { onSave });
    return (
        <div>
            <Link to="/otra" onClick={() => alClicDelLink()}>Ir a otra</Link>
            <div contentEditable="true" suppressContentEditableWarning><a href="/otra">en el texto</a></div>
            <a href="https://externo.example/x">Externo</a>
            <button onClick={() => confirmLeave(onBack ?? (() => {}))}>Volver</button>
            {dialog}
        </div>
    );
}

function montar(props: Parameters<typeof Editor>[0]) {
    render(
        <MemoryRouter initialEntries={['/editar']}>
            <Routes>
                <Route path="/editar" element={<Editor {...props} />} />
                <Route path="/otra" element={<p>OTRA</p>} />
            </Routes>
        </MemoryRouter>,
    );
}

describe('useUnsavedChangesGuard — no perder lo escrito al salir (fase 1)', () => {
    afterEach(cleanup);

    it('sin cambios, los enlaces navegan directo', () => {
        montar({ dirty: false });
        fireEvent.click(screen.getByText('Ir a otra'));
        expect(screen.getByText('OTRA')).toBeTruthy();
    });

    it('REGRESIÓN: con cambios, un enlace del menú pregunta antes de salir', () => {
        montar({ dirty: true });
        fireEvent.click(screen.getByText('Ir a otra'));
        expect(screen.queryByText('OTRA')).toBeNull();
        expect(screen.getByTestId('unsaved-changes-dialog')).toBeTruthy();
        fireEvent.click(screen.getByText('leaveDialog.discard'));
        expect(screen.getByText('OTRA')).toBeTruthy();
    });

    it('«Seguir editando» se queda', () => {
        montar({ dirty: true });
        fireEvent.click(screen.getByText('Ir a otra'));
        fireEvent.click(screen.getByText('leaveDialog.stay'));
        expect(screen.queryByText('OTRA')).toBeNull();
        expect(screen.queryByTestId('unsaved-changes-dialog')).toBeNull();
    });

    it('«Guardar y salir» guarda y sale; si no se guardó, se queda', async () => {
        const onSave = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
        montar({ dirty: true, onSave });
        fireEvent.click(screen.getByText('Ir a otra'));
        await act(async () => { fireEvent.click(screen.getByText('leaveDialog.saveAndLeave')); });
        expect(screen.queryByText('OTRA')).toBeNull();
        await act(async () => { fireEvent.click(screen.getByText('leaveDialog.saveAndLeave')); });
        expect(onSave).toHaveBeenCalledTimes(2);
        expect(screen.getByText('OTRA')).toBeTruthy();
    });

    it('la flecha «Volver» pasa por el mismo aviso', () => {
        const onBack = vi.fn();
        montar({ dirty: true, onBack });
        fireEvent.click(screen.getByText('Volver'));
        expect(onBack).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText('leaveDialog.discard'));
        expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('abrir en otra pestaña (⌘ clic) o un enlace externo no se intercepta', () => {
        montar({ dirty: true });
        act(() => { fireEvent.click(screen.getByText('Ir a otra'), { metaKey: true }); });
        expect(screen.queryByTestId('unsaved-changes-dialog')).toBeNull();
        act(() => { fireEvent.click(screen.getByText('Ir a otra'), { ctrlKey: true }); });
        expect(screen.queryByTestId('unsaved-changes-dialog')).toBeNull();
        act(() => { fireEvent.click(screen.getByText('Externo')); });
        expect(screen.queryByTestId('unsaved-changes-dialog')).toBeNull();
    });

    it('recargar o cerrar con cambios pide confirmación nativa; sin cambios, no', () => {
        montar({ dirty: true });
        const ev = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(ev);
        expect(ev.defaultPrevented).toBe(true);
        cleanup();
        montar({ dirty: false });
        const ev2 = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(ev2);
        expect(ev2.defaultPrevented).toBe(false);
    });

    it('al confirmar se repite el clic: corren los onClick del enlace (p. ej. cerrar el menú en móvil)', () => {
        alClicDelLink.mockClear();
        montar({ dirty: true });
        fireEvent.click(screen.getByText('Ir a otra'));
        expect(alClicDelLink).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText('leaveDialog.discard'));
        expect(alClicDelLink).toHaveBeenCalledTimes(1);
        expect(screen.getByText('OTRA')).toBeTruthy();
    });

    it('un enlace DENTRO del texto que se edita no abre el aviso (el clic es para poner el cursor)', () => {
        montar({ dirty: true });
        act(() => { fireEvent.click(screen.getByText('en el texto')); });
        expect(screen.queryByTestId('unsaved-changes-dialog')).toBeNull();
    });
});
