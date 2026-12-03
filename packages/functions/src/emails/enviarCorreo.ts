import { resend } from './resendClient';
import { ENLACE_DE_PREFERENCIAS, enlaceDeBajaUnClic, enlaceDePreferencias } from './firmaDeCorreo';
import { leerPreferencias } from './preferenciasDeCorreo';
import { REMITENTE } from './remitente';

/**
 * EL ÚNICO LUGAR QUE ENVÍA CORREO (fase 3, defecto 8). Antes había once
 * `resend.emails.send` sueltos: ninguno llevaba `List-Unsubscribe` y el pie
 * «Darse de baja» llevaba a Ajustes (o a una página de baja que no existía).
 * Gmail y Yahoo exigen la baja de un clic a quien envía en cantidad, y sin ella
 * los correos terminan en spam. `enviarCorreoUnico.test.ts` falla si aparece
 * otro `emails.send` en el código.
 *
 * Qué hace:
 *   - `novedades`: no se envía si la dirección se dio de baja;
 *   - pone las cabeceras `List-Unsubscribe` y `List-Unsubscribe-Post`;
 *   - cambia `ENLACE_DE_PREFERENCIAS` del HTML por el enlace firmado;
 *   - un error de Resend LANZA (el SDK lo devuelve en `{ error }` sin lanzar,
 *     y varios llamadores creían haber enviado).
 */

export { ENLACE_DE_PREFERENCIAS };

export type TipoDeCorreo = 'aviso' | 'novedades';

export { REMITENTE };

export interface Correo {
    para: string;
    asunto: string;
    html: string;
    tipo: TipoDeCorreo;
    de?: string;
    responderA?: string;
    /**
     * Clave de idempotencia de Resend (24 h): si la respuesta se pierde y el
     * que llama reintenta, Resend no lo manda dos veces.
     */
    idempotencia?: string;
}

export type ResultadoDelEnvio = { enviado: true; id: string | null } | { enviado: false; motivo: 'baja' };

export async function enviarCorreo(correo: Correo): Promise<ResultadoDelEnvio> {
    const para = correo.para.trim();
    const baja = enlaceDeBajaUnClic(para);
    if (!baja) {
        // Sin el secreto no hay baja firmada. Una novedad sin baja no sale
        // (lanza: el que llama reintenta cuando se arregle); un aviso de la
        // cuenta sí (una verificación no puede quedarse sin enviar).
        console.error('[enviarCorreo] la función no declara CORREO_FIRMA: no hay enlace de baja firmado.');
        if (correo.tipo === 'novedades') throw new Error('Sin CORREO_FIRMA no se envían novedades.');
    }
    if (correo.tipo === 'novedades' && !(await leerPreferencias(para)).novedades) {
        return { enviado: false, motivo: 'baja' };
    }
    const headers: Record<string, string> = baja
        ? { 'List-Unsubscribe': `<${baja}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
        : {};

    const { data, error } = await resend.emails.send({
        from: correo.de ?? REMITENTE,
        to: para,
        subject: correo.asunto,
        html: correo.html.split(ENLACE_DE_PREFERENCIAS).join(enlaceDePreferencias(para)),
        headers,
        ...(correo.responderA ? { replyTo: correo.responderA } : {}),
    }, correo.idempotencia ? { idempotencyKey: correo.idempotencia } : undefined);
    if (error) throw new Error(`Resend: ${error.message ?? 'error desconocido'}`);
    return { enviado: true, id: data?.id ?? null };
}
