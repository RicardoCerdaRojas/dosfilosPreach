/**
 * Qué botones ofrece la página de Suscripción según el estado guardado.
 *
 * Cancelar no cambia el estado: Stripe sigue `active` (o `trialing`) hasta el
 * fin del período, y lo que cuenta es `cancelAtPeriodEnd`. Antes la página
 * esperaba `cancelled`, que `cancelSubscription` escribía y el siguiente
 * evento de Stripe borraba: «Cancelar» y «Reactivar» se mostraban al revés.
 */
export interface EstadoDeSuscripcionEnPagina {
    /** Stripe cobra o va a cobrar (activa o en prueba). */
    activa: boolean;
    /** Activa, pero pedida su cancelación: se ofrece «Reactivar». */
    cancelaAlFinDelPeriodo: boolean;
    /** Se muestra la marca «Cancelada» (pedida o ya terminada). */
    cancelada: boolean;
}

export function estadoDeSuscripcionEnPagina(
    sub: { status?: string | null; cancelAtPeriodEnd?: boolean | null } | null | undefined,
): EstadoDeSuscripcionEnPagina {
    const activa = sub?.status === 'active' || sub?.status === 'trialing';
    const cancelaAlFinDelPeriodo = activa && sub?.cancelAtPeriodEnd === true;
    return { activa, cancelaAlFinDelPeriodo, cancelada: cancelaAlFinDelPeriodo || sub?.status === 'cancelled' };
}
