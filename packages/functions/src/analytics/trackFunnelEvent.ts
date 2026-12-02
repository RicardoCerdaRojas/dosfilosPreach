import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { dispatchToMetaCapi } from './metaCapi';
import { appCheckCallableOptions } from '../config/appCheckOptions';

interface TrackFunnelEventRequest {
    /** Deterministic event id used to dedup against Meta CAPI later. */
    eventId: string;
    /** Funnel event name (matches the client-side FunnelEventName union). */
    eventName: string;
    /** Arbitrary key/value props enriched with UTM context client-side. */
    props?: Record<string, string | number | boolean | null | undefined>;
    /** Client timestamp in ms since epoch — server stamps its own too. */
    timestamp?: number;
    /** Page URL at time of fire. */
    url?: string | null;
    /** `document.referrer` at time of fire. */
    referrer?: string | null;
    /** User agent — useful for bot filtering. */
    userAgent?: string | null;
    /** Tab-session id from sessionStorage. */
    sessionId?: string | null;
}

/**
 * Callable that persists conversion-funnel events into Firestore
 * `funnel_events/{eventId}` so we retain a permanent audit trail
 * independent of GA4 (14-month retention default) and resilient to
 * client-side ad blockers / iOS ATT suppression.
 *
 * Permissions: NO auth required. This endpoint is intentionally
 * public because most funnel events fire BEFORE the visitor signs
 * up — landing_view, cta_hero_click, scroll_depth. Abuse mitigation
 * is rate-limit-by-IP at the platform level (Firebase functions
 * concurrency limits) plus the document id is provided by the
 * client as `eventId` which makes flood detection trivial later if
 * needed (counts of writes per session).
 *
 * Idempotency: `eventId` is the document id, so retrying the same
 * call (network flakiness) is safe — Firestore upserts. The dedup
 * key also lets us later match Meta CAPI server-to-server events
 * with their browser counterparts.
 */
class YaRegistrado extends Error {}

/** Los hitos que solo registra el servidor (`registrarEventoDelServidor`). */
export const EVENTOS_SOLO_DEL_SERVIDOR: ReadonlySet<string> = new Set([
    'register_completed', 'trial_started', 'checkout_completed', 'payment_succeeded',
]);

/** El id que genera `track()` en el navegador: `evt_<ms>_<base36>`. */
export function esIdDeNavegador(eventId: string): boolean {
    return /^evt_\d{10,16}_[a-z0-9]{1,16}$/.test(eventId);
}

export const trackFunnelEvent = onCall<TrackFunnelEventRequest>(
    { ...appCheckCallableOptions(), region: 'us-central1', secrets: ['META_CAPI_ACCESS_TOKEN'] },
    async (request) => {
        const { eventId, eventName, props, timestamp, url, referrer, userAgent, sessionId } = request.data;

        if (!eventId || typeof eventId !== 'string') {
            throw new HttpsError('invalid-argument', 'eventId is required');
        }
        if (!eventName || typeof eventName !== 'string') {
            throw new HttpsError('invalid-argument', 'eventName is required');
        }
        // El navegador no escribe hitos del servidor (relanzamiento, fase 4):
        // sin esto, cualquiera fingía un pago en el tablero o pisaba el alta de
        // otro (`alta_<uid>`), y con CAPI activa mandaba a Meta un Purchase.
        if (!esIdDeNavegador(eventId)) {
            throw new HttpsError('invalid-argument', 'eventId inválido');
        }
        if (EVENTOS_SOLO_DEL_SERVIDOR.has(eventName)) {
            throw new HttpsError('permission-denied', 'Ese evento lo registra el servidor');
        }

        const db = getFirestore();
        const userId = request.auth?.uid ?? null;

        // Strip any undefined values from props — Firestore rejects
        // them and the client may forward them when env vars are
        // missing or optional fields are blank.
        const cleanProps: Record<string, string | number | boolean | null> = {};
        if (props && typeof props === 'object') {
            for (const [k, v] of Object.entries(props)) {
                if (v === undefined) continue;
                cleanProps[k] = v as string | number | boolean | null;
            }
        }

        const ip = (request.rawRequest?.headers['x-forwarded-for'] as string | undefined) ?? null;

        // `create`: un id repetido no pisa lo que ya está.
        const nuevo = await db.collection('funnel_events').doc(eventId).create({
            eventName,
            props: cleanProps,
            userId,
            sessionId: sessionId ?? null,
            clientTimestamp: typeof timestamp === 'number' ? timestamp : null,
            serverTimestamp: FieldValue.serverTimestamp(),
            url: url ?? null,
            referrer: referrer ?? null,
            userAgent: userAgent ?? null,
            // Country + IP are auto-attached by Firebase request context
            // when accessible. Use the X-Forwarded-For header (Firebase
            // sets it from Cloud Load Balancer) when present.
            ip,
        }).catch((error: { code?: number | string }) => {
            // Ya existe (reintento del mismo evento): no se pisa ni se repite en Meta.
            if (error?.code === 6 || error?.code === 'already-exists') throw new YaRegistrado();
            throw error;
        }).then(() => true, (error) => { if (error instanceof YaRegistrado) return false; throw error; });
        if (!nuevo) return { ok: true, eventId };

        // Mirror to Meta Conversions API server-side. Same eventId
        // as the browser pixel so Meta dedups the pair. Fail-soft:
        // a CAPI outage doesn't undo the Firestore write above.
        void dispatchToMetaCapi({
            eventName,
            eventId,
            timestampMs: typeof timestamp === 'number' ? timestamp : Date.now(),
            sourceUrl: url ?? null,
            ip,
            userAgent: userAgent ?? null,
            customData: cleanProps,
        });

        return { ok: true, eventId };
    },
);
