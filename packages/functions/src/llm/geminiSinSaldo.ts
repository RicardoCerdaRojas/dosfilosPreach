/**
 * ¿Este fallo de Gemini es que la cuenta se quedó sin saldo?
 *
 * La API de Gemini del proyecto es PREPAGO. Cuando el saldo se agota, toda
 * llamada devuelve un 429 con «Your prepayment credits are depleted». Un 429
 * también puede ser un límite de velocidad, que se arregla esperando; este no
 * se arregla nunca solo. Tratarlos igual fue el defecto del 2026-09-16: la cola
 * de extracción gastó sus tres intentos en un minuto, la cadena murió y el
 * libro siguió mostrándose «procesando» hasta que el barrido lo dio por caído.
 *
 * Mismo criterio que `OpenAiLlmClient`, que ya separa `insufficient_quota` del
 * 429 pasajero mirando el cuerpo y no el código.
 *
 * Es puro y no arrastra `firebase-functions`: lo usan la política de
 * reintentos, el proxy y la tarea de la cola, y tiene que poder probarse sin
 * la plataforma.
 */

/**
 * El texto que manda Gemini. Se busca en el mensaje y no en el código porque
 * el SDK mete el cuerpo JSON de la respuesta dentro de `message`.
 */
const SIN_SALDO = /prepayment credits (?:are )?depleted|credits are depleted/i;

export function esGeminiSinSaldo(err: unknown): boolean {
    if (!err) return false;
    const e = err as { message?: unknown; cause?: { message?: unknown } };
    const mensajes = [e.message, e.cause?.message, typeof err === 'string' ? err : undefined];
    return mensajes.some((m) => typeof m === 'string' && SIN_SALDO.test(m));
}

/**
 * Lo que ve el usuario cuando el servicio no tiene saldo.
 *
 * Sin nombrar al proveedor ni al modelo (regla de copia: «el asistente»), y sin
 * pedirle que reintente: reintentar no arregla nada hasta que se recargue.
 */
export const MENSAJE_SIN_SALDO =
    'El servicio de lectura está en pausa por un problema de nuestra cuenta, no de tu libro. '
    + 'Ya estamos al tanto; cuando se reanude, podrás continuar desde donde quedó.';

/** Lo mismo para un libro corto, que se lee de una vez y no deja tramos que continuar. */
export const MENSAJE_SIN_SALDO_PASADA_UNICA =
    'El servicio de lectura está en pausa por un problema de nuestra cuenta, no de tu libro. '
    + 'Ya estamos al tanto; vuelve a procesarlo en un rato.';

/** Lo mismo para las funciones del asistente que no leen libros. */
export const MENSAJE_SIN_SALDO_ASISTENTE =
    'El asistente está en pausa por un problema de nuestra cuenta, no de tu trabajo. '
    + 'Ya estamos al tanto; vuelve a intentarlo en un rato.';

/** El `details.code` del error que reciben los clientes, para distinguirlo sin leer el texto. */
export const CODIGO_SIN_SALDO = 'servicio-sin-saldo';
