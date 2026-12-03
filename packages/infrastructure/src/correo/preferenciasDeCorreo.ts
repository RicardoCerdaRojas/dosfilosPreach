/**
 * Cliente de la página de preferencias de correo (fase 3 del relanzamiento).
 * Sin sesión: la autoriza el token firmado del enlace del correo. Habla con la
 * función `preferenciasDeCorreo` (la misma que atiende la baja de un clic).
 */

export const URL_DE_PREFERENCIAS =
    'https://us-central1-dosfilosapp.cloudfunctions.net/preferenciasDeCorreo';

/** Sin la dirección: el enlace no la lleva y la página no la muestra. */
export interface EstadoDePreferencias {
    novedades: boolean;
}

export class EnlaceDePreferenciasInvalido extends Error {
    constructor() {
        super('enlace-invalido');
        this.name = 'EnlaceDePreferenciasInvalido';
    }
}

async function pedir(token: string, init?: RequestInit, fetcher: typeof fetch = fetch): Promise<EstadoDePreferencias> {
    const res = await fetcher(`${URL_DE_PREFERENCIAS}?t=${encodeURIComponent(token)}`, init);
    if (res.status === 400) throw new EnlaceDePreferenciasInvalido();
    if (!res.ok) throw new Error(`preferenciasDeCorreo: ${res.status}`);
    const cuerpo = (await res.json()) as Partial<EstadoDePreferencias>;
    return { novedades: cuerpo.novedades !== false };
}

export function leerPreferenciasDeCorreo(token: string, fetcher?: typeof fetch): Promise<EstadoDePreferencias> {
    return pedir(token, { method: 'GET' }, fetcher);
}

export function guardarPreferenciasDeCorreo(token: string, novedades: boolean, fetcher?: typeof fetch): Promise<EstadoDePreferencias> {
    return pedir(token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ novedades }),
    }, fetcher);
}
