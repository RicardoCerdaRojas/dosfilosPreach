/**
 * Precio mensual de cada plan pagado, en USD (copiado de `plans/` en
 * producción, 2026-12-03). Solo para métricas del admin (ingreso mensual): el
 * cobro lo hace Stripe con el precio de `plans/{id}.stripePriceIds`. Una prueba
 * (web, preciosDelLanding) lo compara con el dominio y con el landing.
 */
export const PRECIO_MENSUAL_USD: Readonly<Record<'basic' | 'pro' | 'team', number>> = {
    basic: 9,
    pro: 14.99,
    team: 44.99,
};

/** El precio de un plan pagado, o 0 si no lo es (free, legado, prueba). */
export function precioMensual(planId: string): number {
    return (PRECIO_MENSUAL_USD as Record<string, number>)[planId] ?? 0;
}
