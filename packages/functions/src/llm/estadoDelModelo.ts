/**
 * La cuenta del modelo se quedó sin saldo: dejar constancia y avisar UNA vez.
 *
 * El 2026-09-16 el saldo prepago de Gemini se agotó y nadie se enteró: el
 * fundador lo notó porque sus libros no avanzaban, y el diagnóstico salió de
 * leer registros. El saldo es de la cuenta entera, así que en ese momento
 * también estaban caídos la exégesis, los sermones y los tutores, para todos.
 *
 * Esto deja el incidente escrito en `config/estadoDelModelo` y pide un correo
 * al operador. El correo lo manda `avisarModeloSinSaldo`, un disparador sobre
 * ese documento: así ni el proxy del asistente ni la cola de extracción tienen
 * que declarar los secretos del correo. Cuando caen diez cadenas a la vez se
 * escribe diez veces, pero sólo se pide UN correo por ventana.
 */

import type { Firestore } from 'firebase-admin/firestore';

export const RUTA_ESTADO_DEL_MODELO = 'config/estadoDelModelo';

/**
 * Cada cuánto, como mucho, se anota que se volvió a ver. Durante un corte cada
 * llamada fallida llegaba acá: sin este piso eran cientos de transacciones
 * sobre un mismo documento y una invocación del disparador por cada una.
 */
export const VENTANA_DE_VISTO_MS = 60 * 1000;

/** Cada cuánto, como mucho, se vuelve a avisar del mismo agotamiento. */
export const VENTANA_DE_AVISO_MS = 6 * 60 * 60 * 1000;

/**
 * El marcador del registro. Fijo y buscable a propósito: una alerta basada en
 * registros de Cloud Logging se arma filtrando por este texto.
 */
export const MARCADOR_SIN_SALDO = 'MODELO_SIN_SALDO';

/** ¿Toca pedir un correo? Puro, para probar la ventana sin Firestore. */
export function tocaAvisar(ultimoAvisoPedido: Date | null, ahora: Date): boolean {
    if (!ultimoAvisoPedido) return true;
    return ahora.getTime() - ultimoAvisoPedido.getTime() >= VENTANA_DE_AVISO_MS;
}

/**
 * Registra que el modelo devolvió «sin saldo». Nunca lanza: el que llama ya
 * está manejando un error y no puede perder el suyo por este.
 *
 * @param origen quién lo vio (`extraccion`, `asistente:<feature>`), para el correo.
 */
export async function registrarSinSaldo(db: Firestore, origen: string): Promise<void> {
    console.error(`🛑 [${MARCADOR_SIN_SALDO}] la cuenta del modelo no tiene saldo (lo vio: ${origen})`);
    try {
        const ref = db.doc(RUTA_ESTADO_DEL_MODELO);
        await db.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            const ahora = new Date();
            const ultimo = aFecha(snap.data()?.avisoPedidoEn);
            const visto = aFecha(snap.data()?.sinSaldoVistoEn);
            const avisar = tocaAvisar(ultimo, ahora);
            const anotar = !visto || ahora.getTime() - visto.getTime() >= VENTANA_DE_VISTO_MS;
            if (!avisar && !anotar) return;
            const patch: Record<string, unknown> = { sinSaldoVistoEn: ahora, sinSaldoOrigen: origen };
            if (avisar) {
                patch.avisoPedidoEn = ahora;
                patch.avisoOrigen = origen;
            }
            tx.set(ref, patch, { merge: true });
        });
    } catch (err) {
        console.error(`[${MARCADOR_SIN_SALDO}] no se pudo registrar el incidente`, err);
    }
}

function aFecha(valor: unknown): Date | null {
    const v = valor as { toDate?: () => Date } | null | undefined;
    return v && typeof v.toDate === 'function' ? v.toDate() : null;
}
