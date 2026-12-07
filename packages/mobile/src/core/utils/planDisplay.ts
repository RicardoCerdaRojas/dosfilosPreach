/**
 * Cómo se dice una semana del plan y cuánto va de una serie, igual en todas
 * las pantallas de la tablet (fundador, 2026-12-07: el inicio mostraba
 * «Cuando la Muerte No Tiene la Última Palabra» arriba y «Lágrimas en el
 * Jardín» en el plan para la misma semana; y «0 de 5» en el plan junto a
 * «0 de 2» en la serie).
 */

/**
 * El título de una semana: el del sermón escrito, si lo hay; si no, el que
 * se planeó. El pastor escribe con otro título que el planeado y lo que va
 * a predicar es lo escrito.
 */
export function planItemTitle(item: { title: string; sermon?: { title?: string | null } | null }): string {
    return item.sermon?.title?.trim() || item.title;
}

/**
 * Cuánto va de la serie: si la serie tiene plan, el del plan (semanas
 * predicadas de las planeadas); si no, sus sermones publicados predicados.
 */
export function seriesProgressCount(
    seriesId: string,
    sermons: readonly { timesPreached: number }[],
    plan: { id: string; preachedCount: number; items: readonly unknown[] } | null | undefined,
): { done: number; total: number } {
    if (plan && plan.id === seriesId && plan.items.length > 0) {
        return { done: plan.preachedCount, total: plan.items.length };
    }
    return { done: sermons.filter((s) => s.timesPreached > 0).length, total: sermons.length };
}
