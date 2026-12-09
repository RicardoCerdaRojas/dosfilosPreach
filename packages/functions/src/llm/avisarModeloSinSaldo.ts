import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { enviarCorreo } from '../emails/enviarCorreo';
import { RUTA_ESTADO_DEL_MODELO, MARCADOR_SIN_SALDO } from './estadoDelModelo';

const ADMIN_EMAIL = 'rdocerda@gmail.com';

/**
 * Manda al operador el correo de «el modelo se quedó sin saldo».
 *
 * Lo dispara `registrarSinSaldo` al escribir un `avisoPedidoEn` nuevo, cosa
 * que hace como mucho una vez cada seis horas. Va en un disparador aparte para
 * que el proxy del asistente y la cola de extracción no tengan que declarar
 * los secretos del correo.
 */
export const avisarModeloSinSaldo = onDocumentWritten(
    {
        document: RUTA_ESTADO_DEL_MODELO,
        region: 'us-central1',
        memory: '256MiB',
        secrets: ['RESEND_API_KEY', 'CORREO_FIRMA'],
        // Un envío fallido se reintenta: `avisoPedidoEn` ya quedó escrito y,
        // sin reintento, el aviso se perdería por seis horas. La clave de
        // idempotencia evita el correo doble.
        retry: true,
    },
    async (event) => {
        const antes = event.data?.before?.data();
        const despues = event.data?.after?.data();
        const pedido = despues?.avisoPedidoEn?.toMillis?.();
        if (!pedido || pedido === antes?.avisoPedidoEn?.toMillis?.()) return;

        const origen = String(despues?.avisoOrigen ?? 'desconocido');
        try {
            await enviarCorreo({
                para: ADMIN_EMAIL,
                tipo: 'aviso',
                asunto: '[DosFilos] El modelo se quedó sin saldo: la plataforma está en pausa',
                html: htmlDelAviso(origen, new Date(pedido)),
                // Un reintento del disparador no manda dos correos.
                idempotencia: `modelo-sin-saldo-${pedido}`,
            });
            console.log(`[${MARCADOR_SIN_SALDO}] aviso enviado al operador (origen: ${origen})`);
        } catch (err) {
            console.error(`[${MARCADOR_SIN_SALDO}] no se pudo mandar el aviso`, err);
            throw err;
        }
    },
);

function htmlDelAviso(origen: string, cuando: Date): string {
    return `
        <p>La API del modelo respondió <strong>«prepayment credits are depleted»</strong>
        (visto por: <code>${escapar(origen)}</code>, ${cuando.toISOString()}).</p>
        <p>El saldo es de la cuenta entera: mientras dure, la lectura de libros, la exégesis,
        los sermones y los tutores fallan para todos los usuarios.</p>
        <ol>
            <li>Recarga el saldo en AI Studio.</li>
            <li>Los libros que quedaron a medias muestran «Reanudar» en su tarjeta y continúan
            desde el último tramo leído, sin volver a pagar lo ya hecho.</li>
        </ol>
        <p>Este aviso no se repite antes de seis horas aunque sigan fallando llamadas.</p>
    `;
}

function escapar(texto: string): string {
    return texto.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
