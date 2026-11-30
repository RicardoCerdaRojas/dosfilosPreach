import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { useUnsavedChangesGuard } from '../useUnsavedChangesGuard';

function Editor({ dirty, onSave, onBack }: { dirty: boolean; onSave?: () => Promise<boolean>; onBack?: () => void }) {
    const { confirmLeave, dialog } = useUnsavedChangesGuard(dirty, { onSave });
    return (
        <div>
            <Link to="/otra">Ir a otra</Link>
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
        const ev = new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true });
        screen.getByText('Ir a otra').dispatchEvent(ev);
        expect(screen.queryByTestId('unsaved-changes-dialog')).toBeNull();
        const ext = new MouseEvent('click', { bubbles: true, cancelable: true });
        screen.getByText('Externo').dispatchEvent(ext);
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
});
