import { useCallback, useState } from 'react';

const CLAVE = 'dosfilos.sermonDetail.fontSize';
export const SERMON_FONT_MIN = 14;
export const SERMON_FONT_MAX = 24;
const POR_DEFECTO = 18;

function leer(): number {
    try {
        const n = Number(window.localStorage.getItem(CLAVE));
        return Number.isFinite(n) && n >= SERMON_FONT_MIN && n <= SERMON_FONT_MAX ? n : POR_DEFECTO;
    } catch {
        return POR_DEFECTO;
    }
}

/**
 * El tamaño de letra del detalle, recordado en este navegador (fase 4.3).
 * Antes volvía a 18 cada vez que se abría un sermón. Por sermón y en la cuenta
 * queda para la fase 5.3.
 */
export function useSermonFontSize() {
    const [size, setSize] = useState(leer);
    const cambiar = useCallback((delta: number) => {
        setSize((s) => {
            const n = Math.min(SERMON_FONT_MAX, Math.max(SERMON_FONT_MIN, s + delta));
            try {
                window.localStorage.setItem(CLAVE, String(n));
            } catch {
                /* sin almacenamiento: vale para esta visita */
            }
            return n;
        });
    }, []);
    return { size, smaller: () => cambiar(-1), larger: () => cambiar(1) };
}
