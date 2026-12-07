import { calendarDay, type PreachingLog } from '@dosfilos/domain';

import { planDay } from './planDisplay';

/**
 * Lo que se puede hacer con una semana del plan desde la tablet (lote 3,
 * «Planes que avanzan», 2026-12-07).
 *
 * El plan sólo avanzaba si el pastor salía del atril y registraba: quien
 * predicó de papel, o en otra iglesia, se quedaba con la semana 1 para
 * siempre —y un plan sin fechas no tenía cómo saber que ya pasó—. Ahora cada
 * semana se puede dar por predicada y elegir para este domingo.
 */

/**
 * El registro rápido de una predicación: sin lugar ni duración, como «Marcar
 * como predicado» del detalle. El registro completo se pide al salir del
 * púlpito; exigirlo aquí haría que marcar cueste más que predicar.
 */
export function quickPreachingLog(at: Date): PreachingLog {
    return { date: at, location: '', durationMinutes: 0 };
}

/**
 * La fecha del registro de «Ya la prediqué».
 *
 * Si la semana tenía fecha y esa fecha ya pasó, se predicó ESE día: el
 * historial no tiene por qué decir que el sermón del domingo 29 se predicó
 * el lunes 7. Se guarda al mediodía local de ese día —no a medianoche UTC—
 * para que cualquier pantalla que lo lea en hora local vea el mismo día. Sin
 * fecha, hoy, o con fecha por delante (se adelantó), ahora.
 */
export function preachedLogDate(scheduledDate: Date | undefined, now: Date): Date {
    if (!scheduledDate) return now;
    const today = calendarDay(now);
    if (calendarDay(scheduledDate) >= today) return now;
    const day = planDay(scheduledDate);
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12, 0, 0, 0);
}

/**
 * Cómo se marca la semana que se destaca en el plan:
 *  - `today`: la ofrece el inicio y su fecha es hoy.
 *  - `this_sunday`: la ofrece el inicio para este domingo (elegida a mano,
 *    sin fecha, o con fecha el domingo que viene).
 *  - `next`: lo que sigue en el plan, pero no es lo que el inicio ofrece, o
 *    no es de esta semana (un plan que empieza en enero). Decir «Este
 *    domingo» ahí contradiría al inicio.
 */
export type WeekMarker = 'today' | 'this_sunday' | 'next';

export function weekMarker(
    scheduledDate: Date | undefined,
    now: Date,
    /** Es lo que el inicio ofrece ahora mismo. */
    offered: boolean,
    /** El pastor lo eligió a mano: vale para este domingo. */
    pinned: boolean,
): WeekMarker {
    if (!offered) return 'next';
    if (pinned || !scheduledDate) return 'this_sunday';
    const day = planDay(scheduledDate);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const days = Math.round((day.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
    if (days === 0) return 'today';
    if (days > 0 && days < 7 && day.getDay() === 0) return 'this_sunday';
    return 'next';
}

/** Hasta cuántos días atrás se pregunta por una semana sin registrar. */
export const ASK_WINDOW_DAYS = 14;

interface AskWeek {
    id: string;
    week: number;
    scheduledDate?: Date;
    preached: boolean;
    sermon?: { id: string };
}

/**
 * «¿La predicaste el domingo 29 nov?»: la semana por la que el inicio
 * pregunta, o `null`.
 *
 * DE CADA PLAN, SÓLO LA ÚLTIMA FECHA QUE YA PASÓ. Si esa está registrada, el
 * plan va al día y no se pregunta por las anteriores: un interrogatorio por
 * cada semana vieja se aprende a ignorar. Se pregunta si:
 *  - tiene sermón publicado (sin él no hay dónde registrar);
 *  - no pasaron más de `ASK_WINDOW_DAYS` días (lo de hace dos meses ya no es
 *    una pregunta, es ruido);
 *  - el pastor no dijo ya que no (`dismissed`, por plan, semana y día: si
 *    la semana cambia de fecha, se vuelve a preguntar).
 *
 * `plans` va en orden de prioridad: el plan en curso primero. Los demás
 * cuentan porque la última semana de una serie la da por terminada el
 * calendario y deja de ser «el plan en curso» justo cuando hay que
 * preguntar por ella.
 */
export function preachedAsk<P extends { id: string; items: readonly AskWeek[] }>(
    plans: readonly P[],
    now: Date,
    dismissed: readonly string[],
): { plan: P; week: P['items'][number]; key: string } | null {
    const today = calendarDay(now);
    const oldest = calendarDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ASK_WINDOW_DAYS));
    for (const plan of plans) {
        let last: P['items'][number] | null = null;
        for (const item of plan.items) {
            if (!item.scheduledDate || calendarDay(item.scheduledDate) >= today) continue;
            if (!last || calendarDay(item.scheduledDate) > calendarDay(last.scheduledDate!)) last = item;
        }
        if (!last || last.preached || !last.sermon) continue;
        const day = calendarDay(last.scheduledDate!);
        if (day < oldest) continue;
        const key = `${plan.id}/${last.id}/${day}`;
        if (dismissed.includes(key)) continue;
        return { plan, week: last, key };
    }
    return null;
}

export interface WeekActions {
    /** Abrir en el atril: el botón principal sólo en la semana destacada. */
    pulpit: 'primary' | 'secondary' | null;
    read: boolean;
    markPreached: boolean;
    pinThisSunday: boolean;
}

/**
 * Qué botones lleva una semana. UNO SOLO PRINCIPAL POR PLAN: con cinco
 * semanas escritas había cinco «Abrir en el atril» rellenos compitiendo y
 * ninguno decía cuál era el de este domingo. El relleno va en la semana
 * destacada; en las demás, el mismo botón con borde.
 *
 * Sin sermón publicado no hay nada que abrir ni dónde registrar: la semana
 * dice dónde se termina de escribir.
 */
export function weekActions(week: {
    hasSermon: boolean;
    preached: boolean;
    /** La semana destacada del plan (la de este domingo, o lo que sigue). */
    focus: boolean;
    /** Ya es lo que el inicio ofrece: elegirla otra vez no cambia nada. */
    offered: boolean;
}): WeekActions {
    if (!week.hasSermon) return { pulpit: null, read: false, markPreached: false, pinThisSunday: false };
    return {
        pulpit: week.focus ? 'primary' : 'secondary',
        read: true,
        markPreached: !week.preached,
        pinThisSunday: !week.preached && !week.offered,
    };
}
