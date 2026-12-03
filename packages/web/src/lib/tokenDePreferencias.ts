/**
 * El token del enlace de preferencias de correo (fase 3) NO debe quedar en la
 * URL: GA4, Clarity y el píxel de Meta mandan la URL completa a sus
 * servidores, y SessionTracker guarda `location.search`. `main.tsx` lo saca de
 * la URL ANTES de iniciar nada y, en esa ruta, ni siquiera inicia la analítica.
 */
export const RUTA_DE_PREFERENCIAS = '/preferencias-de-correo';

let token: string | null = null;

export function esRutaDePreferencias(pathname: string = window.location.pathname): boolean {
    return pathname.replace(/\/+$/, '') === RUTA_DE_PREFERENCIAS;
}

/** Guarda el token en memoria y lo borra de la barra de direcciones. */
export function capturarTokenDePreferencias(): void {
    try {
        if (!esRutaDePreferencias()) return;
        const url = new URL(window.location.href);
        const t = url.searchParams.get('t');
        if (!t) return;
        token = t;
        url.searchParams.delete('t');
        window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
        // Sin History API el token queda en la URL; la página igual funciona.
    }
}

export function tokenDePreferencias(): string | null {
    return token;
}
