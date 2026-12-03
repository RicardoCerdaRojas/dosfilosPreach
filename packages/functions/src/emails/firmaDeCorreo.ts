import { createHmac, timingSafeEqual } from 'node:crypto';
import { APP_URL } from '../config/urls';

/**
 * Enlaces firmados de preferencias y baja (relanzamiento, fase 3 —
 * docs/FASE_RELANZAMIENTO_2026-12.md §6, defecto 8).
 *
 * Las preferencias son por DIRECCIÓN, no por uid: la misma baja sirve para un
 * pastor, para alguien que bajó el manual sin cuenta y para quien recibió un
 * recurso compartido. Quien tiene el enlace solo puede cambiar las
 * preferencias de esa dirección, y nada más.
 *
 * El secreto vive en Secret Manager (`CORREO_FIRMA`). Toda función que envía
 * correo lo declara; `scripts/check-functions-secrets.sh` lo exige.
 */

/** URL pública de la función que atiende la baja con un clic (RFC 8058). */
export const URL_DE_BAJA = 'https://us-central1-dosfilosapp.cloudfunctions.net/preferenciasDeCorreo';

/**
 * Marcador que las plantillas ponen donde va el enlace de preferencias;
 * `enviarCorreo` lo cambia por el enlace firmado de cada destinatario.
 */
export const ENLACE_DE_PREFERENCIAS = '{{enlace_de_preferencias}}';

/** Página de preferencias, sin sesión. */
export const PAGINA_DE_PREFERENCIAS = `${APP_URL}/preferencias-de-correo`;

/** La dirección tal como llega el correo: sin espacios y en minúsculas. */
export function normalizarCorreo(correo: string): string {
    return correo.trim().toLowerCase();
}

function claveDeFirma(): string | null {
    const k = process.env.CORREO_FIRMA;
    return k && k.length >= 32 ? k : null;
}

const hmac = (clave: string, texto: string) => createHmac('sha256', clave).update(texto).digest('base64url');

/**
 * Id del documento de preferencias: un HMAC de la dirección, NO un sha256
 * suelto. El sha256 del correo normalizado es justo lo que Meta y Google usan
 * para cruzar audiencias; un HMAC con secreto no se puede cruzar con nada.
 * `null` sin el secreto.
 */
export function idDePreferencias(correo: string): string | null {
    const clave = claveDeFirma();
    return clave ? hmac(clave, `id:v1:${normalizarCorreo(correo)}`) : null;
}

/**
 * El token del enlace: `id.firma`. NO lleva la dirección (antes iba en
 * base64): la URL la ven la analítica, el historial y cualquiera a quien se
 * reenvíe el correo. Con el token solo se cambian las preferencias de esa
 * dirección. `null` sin el secreto.
 */
export function firmarCorreo(correo: string): string | null {
    const clave = claveDeFirma();
    const id = idDePreferencias(correo);
    return clave && id ? `${id}.${hmac(clave, `firma:v1:${id}`).slice(0, 22)}` : null;
}

/** El id de preferencias que el enlace autoriza, o `null` si la firma no cuadra. */
export function verificarFirma(token: unknown): string | null {
    const clave = claveDeFirma();
    if (!clave || typeof token !== 'string' || token.length > 200) return null;
    const [id, recibida, ...resto] = token.split('.');
    if (!id || !recibida || resto.length > 0 || !/^[A-Za-z0-9_-]{43}$/.test(id)) return null;
    const esperada = Buffer.from(hmac(clave, `firma:v1:${id}`).slice(0, 22));
    const dada = Buffer.from(recibida);
    if (esperada.length !== dada.length || !timingSafeEqual(esperada, dada)) return null;
    return id;
}

/** Enlace del pie: la página de preferencias de esa dirección. */
export function enlaceDePreferencias(correo: string): string {
    const t = firmarCorreo(correo);
    return t ? `${PAGINA_DE_PREFERENCIAS}?t=${t}` : PAGINA_DE_PREFERENCIAS;
}

/** Enlace de la cabecera `List-Unsubscribe`; `null` sin secreto. */
export function enlaceDeBajaUnClic(correo: string): string | null {
    const t = firmarCorreo(correo);
    return t ? `${URL_DE_BAJA}?t=${t}` : null;
}
