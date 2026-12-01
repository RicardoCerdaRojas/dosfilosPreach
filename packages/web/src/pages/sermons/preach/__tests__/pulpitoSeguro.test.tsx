import { describe, it, expect, vi } from 'vitest';
import { renderHook, act, render } from '@testing-library/react';
import { usePreachTimer, formatPreachTime } from '../usePreachTimer';
import { usePreachShortcuts, isTypingTarget } from '../usePreachShortcuts';
import { useWakeLock } from '@/hooks/useWakeLock';

describe('cronómetro con el reloj (fase 5.1)', () => {
    it('REGRESIÓN: cuenta por el reloj, no por ticks (una pestaña frenada no lo atrasa)', () => {
        let ahora = 1_000_000;
        const { result, rerender } = renderHook(() => usePreachTimer(30, () => ahora));
        act(() => result.current.start());
        // Diez minutos sin un solo tick (pestaña en segundo plano).
        ahora += 10 * 60_000;
        rerender();
        expect(result.current.elapsedSeconds).toBe(600);
        expect(result.current.timeLeft).toBe(20 * 60);
    });

    it('pausar acumula; volver a arrancar sigue desde ahí', () => {
        let ahora = 0;
        const { result, rerender } = renderHook(() => usePreachTimer(30, () => ahora));
        act(() => result.current.start());
        ahora = 90_000;
        act(() => result.current.pause());
        ahora = 500_000; // tiempo en pausa: no cuenta
        rerender();
        expect(result.current.elapsedSeconds).toBe(90);
        act(() => result.current.start());
        ahora = 530_000;
        rerender();
        expect(result.current.elapsedSeconds).toBe(120);
    });

    it('pasado el tiempo sigue contando: «+1:05»', () => {
        let ahora = 0;
        const { result, rerender } = renderHook(() => usePreachTimer(1, () => ahora));
        act(() => result.current.start());
        ahora = 125_000;
        rerender();
        expect(result.current.timeLeft).toBe(-65);
        expect(formatPreachTime(result.current.timeLeft)).toBe('+1:05');
        expect(formatPreachTime(605)).toBe('10:05');
    });

    it('cambiar la duración vuelve a cero', () => {
        let ahora = 0;
        const { result, rerender } = renderHook(() => usePreachTimer(30, () => ahora));
        act(() => result.current.start());
        ahora = 60_000;
        act(() => result.current.setTargetMinutes(45));
        rerender();
        expect(result.current.running).toBe(false);
        expect(result.current.timeLeft).toBe(45 * 60);
    });
});

describe('atajos seguros (fase 5.1)', () => {
    const montar = () => {
        const h = { blackout: vi.fn(), fullscreen: vi.fn(), escape: vi.fn() };
        renderHook(() => usePreachShortcuts(h));
        return h;
    };

    it('B y F funcionan sobre el texto', () => {
        const h = montar();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b' }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F' }));
        expect(h.blackout).toHaveBeenCalledTimes(1);
        expect(h.fullscreen).toHaveBeenCalledTimes(1);
    });

    it('REGRESIÓN: escribir una «b» en un campo ya no apaga la pantalla', () => {
        const h = montar();
        const { container } = render(<input />);
        const input = container.querySelector('input')!;
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }));
        expect(h.blackout).not.toHaveBeenCalled();
        expect(isTypingTarget(input)).toBe(true);
    });

    it('con un diálogo abierto tampoco (ni Esc: es del diálogo); con Ctrl/⌘ o tecla mantenida tampoco', () => {
        const h = montar();
        const { container, unmount } = render(<div role="dialog"><button>x</button></div>);
        container.querySelector('button')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', metaKey: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', repeat: true }));
        container.querySelector('button')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(h.fullscreen).not.toHaveBeenCalled();
        expect(h.blackout).not.toHaveBeenCalled();
        expect(h.escape).not.toHaveBeenCalled();
        unmount();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        expect(h.escape).toHaveBeenCalled();
    });

    it('dentro de un menú (búsqueda por letra) tampoco', () => {
        const h = montar();
        const { container } = render(<div role="menu"><div role="menuitem" tabIndex={0}>Intro</div></div>);
        container.querySelector('[role=menuitem]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }));
        expect(h.blackout).not.toHaveBeenCalled();
    });
});

describe('pantalla encendida (fase 5.1)', () => {
    it('la pide al entrar, la vuelve a pedir al volver a la pestaña y la suelta al salir', async () => {
        const release = vi.fn().mockResolvedValue(undefined);
        const request = vi.fn().mockResolvedValue({ release });
        Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
        const { unmount } = renderHook(() => useWakeLock(true));
        await act(async () => {});
        expect(request).toHaveBeenCalledWith('screen');
        Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
        await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
        expect(request).toHaveBeenCalledTimes(2);
        unmount();
        expect(release).toHaveBeenCalled();
    });

    it('REVISIÓN: dos vueltas a la pestaña no dejan un bloqueo sin soltar', async () => {
        const locks: { release: ReturnType<typeof vi.fn> }[] = [];
        const request = vi.fn().mockImplementation(async () => {
            const l = { release: vi.fn().mockResolvedValue(undefined) };
            locks.push(l);
            return l;
        });
        Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
        Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
        const { unmount } = renderHook(() => useWakeLock(true));
        await act(async () => {});
        await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
        await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
        unmount();
        expect(locks).toHaveLength(3);
        expect(locks.every((l) => l.release.mock.calls.length >= 1)).toBe(true);
    });

    it('sin soporte no hace nada', () => {
        Object.defineProperty(navigator, 'wakeLock', { value: undefined, configurable: true });
        expect(() => renderHook(() => useWakeLock(true))).not.toThrow();
    });
});
