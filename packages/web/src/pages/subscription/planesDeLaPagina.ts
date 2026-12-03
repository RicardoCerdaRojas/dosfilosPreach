import type { VistaDeCuenta } from '@dosfilos/domain';

/**
 * Orden y situación de los planes en Suscripción (fase 2, §5): solo planes que
 * se pagan (ni «Free», ni los internos `prueba` y `esencial`), el sugerido
 * primero — el que eligió al registrarse, o Pro — y el resto por precio.
 */
export function ordenarPlanes<P extends { id: string; pricing?: { monthly?: number } | null }>(
    planes: readonly P[],
    sugerido: string | null | undefined,
): P[] {
    const pagados = planes.filter((p) => (p.pricing?.monthly ?? 0) > 0);
    const primero = pagados.some((p) => p.id === sugerido) ? sugerido : 'pro';
    return [...pagados].sort((a, b) =>
        a.id === primero ? -1 : b.id === primero ? 1 : (a.pricing?.monthly ?? 0) - (b.pricing?.monthly ?? 0));
}

const CON_STRIPE_VIVO = new Set(['pago', 'pago-en-prueba', 'pago-en-gracia', 'cancela-al-fin']);

/** Si hay una suscripción de Stripe que cuidar, y qué plan es «el actual». */
export function situacionDePago(vista: VistaDeCuenta | null): { stripeVivo: boolean; planVigente: string | null } {
    if (!vista) return { stripeVivo: false, planVigente: null };
    const stripeVivo = CON_STRIPE_VIVO.has(vista.estado);
    const planVigente = stripeVivo || vista.estado === 'cortesia' ? vista.planId : null;
    return { stripeVivo, planVigente };
}
