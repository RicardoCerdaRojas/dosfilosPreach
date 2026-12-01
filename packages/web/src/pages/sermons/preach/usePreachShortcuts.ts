import { useEffect } from 'react';

/** ¿La tecla va a un lugar donde se escribe, o hay un diálogo abierto? */
export function isTypingTarget(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    if (!el || typeof el.closest !== 'function') return false;
    if (el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return true;
    return !!el.closest('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]');
}

/**
 * Los atajos del púlpito (fase 5.1): B pantalla negra, F pantalla completa,
 * Esc salir de las dos. Antes se disparaban mientras se escribía (la
 * duración del cronómetro, una nota): escribir «b» apagaba la pantalla.
 * Ahora se ignoran en campos de texto y con un diálogo abierto, y no se
 * mezclan con Ctrl/⌘/Alt.
 */
export function usePreachShortcuts(handlers: { blackout: () => void; fullscreen: () => void; escape: () => void }) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
            if (e.key === 'Escape') {
                // Con un diálogo o un menú abierto, Esc es de ellos.
                if (!isTypingTarget(e.target) && !document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) handlers.escape();
                return;
            }
            if (isTypingTarget(e.target)) return;
            if (e.key === 'b' || e.key === 'B') handlers.blackout();
            if (e.key === 'f' || e.key === 'F') {
                e.preventDefault();
                handlers.fullscreen();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [handlers]);
}
