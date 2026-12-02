/**
 * Los hitos del embudo que solo el servidor sabe con certeza (relanzamiento,
 * fase 4 — docs/FASE_RELANZAMIENTO_2026-12.md §7): el alta, la prueba dada y el
 * pago. Quedan en `funnel_events` (la fuente de verdad del tablero) y van a la
 * API de conversiones de Meta con el correo cifrado, que mejora la atribución.
 *
 * El `eventId` es estable (`alta_<uid>`, `prueba_<uid>`, `checkout_<sesión>`):
 * el navegador dispara el mismo evento al píxel con ese id y Meta cuenta uno.
 * Un reintento del servidor pisa el mismo documento: no hay duplicados.
 *
 * Nunca rompe a quien lo llama: un alta o un pago no fallan por la analítica.
 * Sin `META_CAPI_ACCESS_TOKEN`, el envío a Meta no hace nada.
 */
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { dispatchToMetaCapi, hashEmail } from './metaCapi';

export type EventoDelServidor = 'register_completed' | 'trial_started' | 'checkout_completed' | 'payment_succeeded';

export interface DatosDelEvento {
    eventId: string;
    eventName: EventoDelServidor;
    userId: string;
    email?: string | null;
    props?: Record<string, string | number | boolean>;
    /** Del pedido del navegador, si lo hay (el alta): mejora el emparejamiento en Meta. */
    ip?: string | null;
    userAgent?: string | null;
}

export async function registrarEventoDelServidor(datos: DatosDelEvento): Promise<void> {
    const ahora = Date.now();
    try {
        await getFirestore().collection('funnel_events').doc(datos.eventId).set({
            eventName: datos.eventName,
            props: datos.props ?? {},
            userId: datos.userId,
            sessionId: null,
            clientTimestamp: null,
            serverTimestamp: FieldValue.serverTimestamp(),
            origen: 'servidor',
        });
    } catch (error) {
        console.warn(`[eventoDelServidor] ${datos.eventName} ${datos.eventId} no se guardó`, error);
    }
    await dispatchToMetaCapi({
        eventName: datos.eventName,
        eventId: datos.eventId,
        timestampMs: ahora,
        sourceUrl: null,
        ip: datos.ip ?? null,
        userAgent: datos.userAgent ?? null,
        customData: datos.props ?? {},
        ...(datos.email ? { hashedEmail: hashEmail(datos.email) } : {}),
    }).catch((error) => console.warn(`[eventoDelServidor] Meta ${datos.eventName} falló`, error));
}
