import { calendarDay, compareUpcomingPlans, type PlanItemState, type PlanStatus } from '@dosfilos/domain';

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

/** La actividad de un plan, en milisegundos: su última edición, o su creación. */
export function planActivity(plan: { updatedAt?: Date; createdAt?: Date }): number {
    return Math.max(plan.updatedAt?.getTime() ?? 0, plan.createdAt?.getTime() ?? 0);
}

const STATUS_RANK: Record<PlanStatus, number> = { active: 0, upcoming: 1, empty: 2, finished: 3 };

/**
 * La lista de Planes: por ESTADO, no por fecha (primero el que se predica,
 * después los que vienen, los terminados al final). Entre los que vienen, el
 * mismo orden con que el inicio elige el plan en curso (`pickCurrentPlan`):
 * el que empieza antes; sin fechas, el último tocado. Las dos pantallas no
 * se contradicen.
 */
export function orderPlansForList<
    T extends { status: PlanStatus; items: readonly PlanItemState[]; updatedAt?: Date; createdAt?: Date },
>(plans: readonly T[], now: Date = new Date()): T[] {
    const priority = { itemsOf: (plan: T) => plan.items, activityOf: planActivity, now };
    return [...plans].sort((a, b) => {
        const byStatus = STATUS_RANK[a.status] - STATUS_RANK[b.status];
        if (byStatus !== 0) return byStatus;
        return a.status === 'upcoming' ? compareUpcomingPlans(a, b, priority) : 0;
    });
}

/**
 * El día de calendario de una fecha del plan, como fecha local a medianoche.
 *
 * El planificador guarda las fechas como medianoche UTC: leída en Chile, la
 * semana del domingo 30 decía «29 nov» en Planes mientras el inicio decía
 * «30 nov» (fundador, 2026-12-07). `calendarDay` es la regla del plan y la
 * del inicio; esto la vuelve una fecha que se puede formatear.
 */
export function planDay(date: Date): Date {
    const key = calendarDay(date);
    return new Date(Math.floor(key / 10000), Math.floor((key % 10000) / 100) - 1, key % 100);
}

/** «30 nov»: el día de una semana del plan, igual en todas las pantallas. */
export function planDateLabel(date: Date, language: string): string {
    // Mes con nombre: «11/10» se lee al revés en inglés.
    return planDay(date).toLocaleDateString(language, { day: 'numeric', month: 'short' });
}
