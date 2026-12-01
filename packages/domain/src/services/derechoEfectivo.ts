/**
 * Qué derecho tiene HOY una cuenta, y con los límites de qué plan
 * (relanzamiento, fase 0 — docs/FASE_RELANZAMIENTO_2026-12.md §4.1).
 *
 * Antes, cada límite leía `subscription.planId` suelto y, si faltaba, caía en
 * `'basic'`. Así, una cuenta sin suscripción tenía límites de Personal y un
 * cancelado o moroso conservaba su plan pagado para siempre. Desde aquí, la
 * situación la decide el ESTADO, no solo el plan.
 *
 * COPIA IDÉNTICA en `packages/functions/src/billing/derechoEfectivo.ts`
 * (functions no importa el dominio). `derechoEfectivoParity.test.ts` exige que
 * las dos sean iguales desde la marca de abajo. Se edita aquí y se copia.
 */

// @copia-desde-aqui

/**
 * Plan cuyos límites rigen en el acceso esencial (`plans/esencial`, fase 1):
 * 20 consultas al mes, sin libros nuevos ni proyectos (decisión D3).
 */
export const PLAN_ESENCIAL = 'esencial';

/**
 * Plan de la prueba completa (`plans/prueba`, fase 1): las funciones de Pro con
 * los topes de prueba (decisiones D1 y D2).
 */
export const PLAN_DE_PRUEBA = 'prueba';

/** Días de la prueba completa, sin tarjeta (decisión D4). */
export const DIAS_DE_PRUEBA = 30;

/**
 * Si `plans/esencial` o `plans/prueba` faltaran (despliegue antes de sembrarlos),
 * rigen estos en vez de bloquear al pastor con «Plan no encontrado».
 */
export const PLAN_DE_RESPALDO: Readonly<Record<string, string>> = { [PLAN_ESENCIAL]: 'free', [PLAN_DE_PRUEBA]: 'pro' };

/** Planes que no se pagan: no hacen cortesía ni pago aunque estén «activos». */
const PLANES_SIN_PAGO: readonly string[] = ['free', PLAN_ESENCIAL, PLAN_DE_PRUEBA];

/** Días de gracia desde el primer pago fallido (decisión D10). */
export const DIAS_DE_GRACIA = 7;

export type SituacionDeCuenta = 'admin' | 'prueba' | 'pago' | 'cortesia' | 'esencial';

export type MotivoDeDerecho =
    | 'admin'
    | 'prueba-vigente'
    | 'stripe-vigente'
    | 'stripe-en-gracia'
    | 'cancelada-hasta-fin-de-periodo'
    | 'cortesia'
    | 'prueba-vencida'
    | 'stripe-terminada'
    | 'stripe-gracia-vencida'
    /** `past_due` sin fecha de mora todavía (llegó antes que `invoice.payment_failed`). */
    | 'stripe-mora-sin-fecha'
    | 'stripe-sin-pago'
    | 'plan-gratuito'
    | 'sin-suscripcion'
    | 'estado-desconocido';

export interface DerechoEfectivo {
    situacion: SituacionDeCuenta;
    /** El plan cuyos límites rigen. */
    planId: string;
    motivo: MotivoDeDerecho;
    /** Hasta cuándo dura esta situación, si tiene fin (prueba, gracia, período). */
    hasta: Date | null;
}

/** Una fecha como llega de Firestore (Timestamp), de la entidad (Date) o cruda. */
export type FechaCruda = Date | { toDate(): Date } | number | string | null | undefined;

/** Lo mínimo que la regla necesita de la cuenta. Estructural a propósito. */
export interface CuentaParaDerecho {
    role?: unknown;
    trial?: { fin?: FechaCruda } | null;
    subscription?: {
        planId?: string | null;
        status?: string | null;
        id?: unknown;
        stripeSubscriptionId?: unknown;
        cancelAtPeriodEnd?: boolean | null;
        currentPeriodEnd?: FechaCruda;
        trialEnd?: FechaCruda;
        pastDueSince?: FechaCruda;
        lastPaymentError?: { attemptedAt?: FechaCruda } | null;
    } | null;
}

/**
 * Los estados que se guardan en Firestore. Stripe dice `canceled` (con una
 * ele) e `incomplete_expired`; la app siempre escribió `cancelled`. El
 * webhook traduce con esto, una sola vez, y nadie más ve el crudo de Stripe.
 */
export type EstadoDeSuscripcion =
    | 'active'
    | 'trialing'
    | 'past_due'
    | 'unpaid'
    | 'incomplete'
    | 'paused'
    | 'cancelled';

export function normalizarEstadoStripe(estado: string | null | undefined): EstadoDeSuscripcion {
    switch (estado) {
        case 'active':
        case 'trialing':
        case 'past_due':
        case 'unpaid':
        case 'incomplete':
        case 'paused':
            return estado;
        case 'canceled':
        case 'cancelled':
        case 'incomplete_expired':
            return 'cancelled';
        default:
            // Un estado que Stripe agregue mañana no debe regalar acceso.
            return 'incomplete';
    }
}

export function aFecha(valor: FechaCruda): Date | null {
    if (valor === null || valor === undefined) return null;
    if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor;
    if (typeof valor === 'object' && typeof (valor as { toDate?: unknown }).toDate === 'function') {
        return aFecha((valor as { toDate(): Date }).toDate());
    }
    if (typeof valor === 'number' || typeof valor === 'string') {
        const f = new Date(valor);
        return Number.isNaN(f.getTime()) ? null : f;
    }
    return null;
}

const esIdDeStripe = (v: unknown): v is string => typeof v === 'string' && v.startsWith('sub_');

/**
 * El id de la suscripción de Stripe guardada. Vive en `id` (webhook de un
 * usuario existente) o en `stripeSubscriptionId` (registro con pago primero).
 */
export function idDeSuscripcionDeStripe(sub: CuentaParaDerecho['subscription']): string | null {
    if (esIdDeStripe(sub?.id)) return sub.id;
    if (esIdDeStripe(sub?.stripeSubscriptionId)) return sub.stripeSubscriptionId;
    return null;
}
const esPlanPagado = (p: string | null | undefined): p is string => !!p && !PLANES_SIN_PAGO.includes(p);
const DIA_MS = 24 * 60 * 60 * 1000;

export function derechoEfectivo(cuenta: CuentaParaDerecho | null | undefined, ahora: Date): DerechoEfectivo {
    const esencial = (motivo: MotivoDeDerecho): DerechoEfectivo =>
        ({ situacion: 'esencial', planId: PLAN_ESENCIAL, motivo, hasta: null });
    const sub = cuenta?.subscription ?? null;

    if (cuenta?.role === 'super_admin') {
        return { situacion: 'admin', planId: sub?.planId || 'team', motivo: 'admin', hasta: null };
    }

    // 1. Una suscripción de Stripe manda: es lo que se paga.
    if (sub && idDeSuscripcionDeStripe(sub)) {
        const planId = esPlanPagado(sub.planId) ? sub.planId : null;
        const estado = normalizarEstadoStripe(sub.status);
        if (!planId) return esencial('plan-gratuito');
        if (estado === 'active' || estado === 'trialing') {
            const fin = aFecha(sub.currentPeriodEnd);
            if (sub.cancelAtPeriodEnd) {
                // Pedida la cancelación (Stripe sigue `active` hasta el fin):
                // pasado el fin terminó, aunque no haya llegado `deleted`.
                if (fin && ahora >= fin) return esencial('stripe-terminada');
                return { situacion: 'pago', planId, motivo: 'cancelada-hasta-fin-de-periodo', hasta: fin };
            }
            return { situacion: 'pago', planId, motivo: 'stripe-vigente', hasta: fin };
        }
        if (estado === 'past_due') {
            const desde = aFecha(sub.pastDueSince) ?? aFecha(sub.lastPaymentError?.attemptedAt);
            const fin = desde ? new Date(desde.getTime() + DIAS_DE_GRACIA * DIA_MS) : null;
            if (fin && ahora < fin) return { situacion: 'pago', planId, motivo: 'stripe-en-gracia', hasta: fin };
            return esencial(fin ? 'stripe-gracia-vencida' : 'stripe-mora-sin-fecha');
        }
        if (estado === 'cancelled') {
            const fin = aFecha(sub.currentPeriodEnd);
            if (sub.cancelAtPeriodEnd && fin && ahora < fin) {
                return { situacion: 'pago', planId, motivo: 'cancelada-hasta-fin-de-periodo', hasta: fin };
            }
            return esencial('stripe-terminada');
        }
        // unpaid, incomplete, paused: Stripe no está cobrando.
        return esencial('stripe-sin-pago');
    }

    // 2. Cortesía: plan pagado y activo, asignado desde el panel, sin Stripe.
    //    Va antes que la prueba: una cortesía de Equipo no baja a Pro.
    const estado = normalizarEstadoStripe(sub?.status);
    if (sub && esPlanPagado(sub.planId) && estado === 'active') {
        return { situacion: 'cortesia', planId: sub.planId, motivo: 'cortesia', hasta: null };
    }

    // 3. La prueba completa (fase 1 escribe `trial`; hoy no la tiene nadie).
    const finPrueba = aFecha(cuenta?.trial?.fin);
    if (finPrueba && ahora < finPrueba) {
        return { situacion: 'prueba', planId: PLAN_DE_PRUEBA, motivo: 'prueba-vigente', hasta: finPrueba };
    }

    // 4. Lo demás sin Stripe: prueba dada desde el panel, o nada.
    if (!sub || !sub.planId) return esencial(finPrueba ? 'prueba-vencida' : 'sin-suscripcion');
    if (!esPlanPagado(sub.planId)) return esencial('plan-gratuito');
    if (estado === 'trialing') {
        // `extendUserTrialAdmin` deja `trialing` sin Stripe: vale hasta `trialEnd`.
        const fin = aFecha(sub.trialEnd);
        if (fin && ahora < fin) return { situacion: 'prueba', planId: sub.planId, motivo: 'prueba-vigente', hasta: fin };
        return esencial('prueba-vencida');
    }
    if (estado === 'cancelled') return esencial('stripe-terminada');
    return esencial('estado-desconocido');
}
