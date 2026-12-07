import { planDateLabel, planDay } from './planDisplay';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** La semana del plan a la que corresponde lo que ofrece el inicio. */
export interface PlanWeekRef {
    week: number;
    /** Cuántas semanas tiene el plan. */
    total: number;
    planTitle: string;
}

/** El día de una fecha del plan, dicho como lo diría el pastor: «Hoy · 7 dic», «Este domingo · 13 dic». */
export function dayLabel(t: Translate, language: string, now: number, date: Date): string {
    // El mismo día de calendario que usa el plan y que muestra Planes: una
    // fecha guardada sin hora se lee en UTC.
    const day = planDay(date);
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const days = Math.round((day.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
    const formatted = planDateLabel(date, language);
    if (days === 0) return t('home:next_today', { date: formatted });
    if (days > 0 && days < 7 && day.getDay() === 0) return t('home:next_this_sunday', { date: formatted });
    if (days < 0) return t('home:next_past', { date: formatted });
    return t('home:next_on', { date: formatted });
}

/**
 * El rótulo de la tarjeta de lo que se predica: «Elegido por ti», el día
 * («Este domingo · 13 dic») o, en un plan sin fechas, la semana CON su plan
 * —«Semana 1 de 5 · Jonás»—. Una «Semana 1» suelta no decía de qué
 * (fundador, 2026-12-07).
 */
export function nextCardLabel(
    t: Translate,
    language: string,
    now: number,
    { date, planWeek, pinned }: { date?: Date; planWeek?: PlanWeekRef; pinned: boolean },
): string {
    if (pinned) return t('home:next_chosen');
    if (date) return dayLabel(t, language, now, date);
    if (planWeek) {
        return t('home:next_week_of_plan', { week: planWeek.week, total: planWeek.total, plan: planWeek.planTitle });
    }
    return t('home:next_to_preach');
}
