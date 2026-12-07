/**
 * Qué sermón ofrece el inicio como «este domingo» (fase «Atril: tinta y lectura»).
 *
 * EN ESTE ORDEN:
 * 1. El que el pastor ELIGIÓ a mano («Cambiar»). Manda sobre todo, porque la
 *    app no siempre puede saberlo: un plan sin fechas, o semanas predicadas
 *    sin registrarlas. Vale para el domingo para el que se eligió: vence esa
 *    noche, o antes si se registra que se predicó.
 * 2. El que tiene FECHA DE PREDICACIÓN esta semana (hoy y los seis días que
 *    siguen), el más cercano, si no se registró que se predicó desde esa
 *    fecha. Es la misma ventana que «Esta semana» en la web. Antes la tablet
 *    no leía la fecha: un sermón suelto, con fecha de hoy, no salía nunca
 *    (lo vio el fundador, 2026-12-06).
 * 3. Si hay plan con algo por delante, ESO: escrito, el sermón; sin
 *    escribir, se dice que falta escribirlo. Antes caía al «más viejo sin
 *    predicar» y ofrecía la semana 2 de una serie que iba por la 5.
 * 4. Sin plan: el más viejo sin predicar, sin contar lo que el plan dejó
 *    atrás; si ya se predicaron todos, el más reciente.
 */
import { calendarDay, localDayFrom, storedDay } from '@dosfilos/domain';

export interface NextCandidate {
    id: string;
    timesPreached: number;
    publishedAt?: Date | null;
    /** La fecha de predicación que el pastor puso en la web. */
    scheduledDate?: Date | null;
    /** La última vez que se registró que se predicó. */
    lastPreachedAt?: Date | null;
    versionOf?: string;
    sourceSermonId?: string;
}

export interface PinnedNext {
    sermonId: string;
    /** Cuántas veces estaba predicado al elegirlo: si sube, ya se predicó. */
    preachedAtPin: number;
    pinnedAt: number;
    /** Hasta cuándo vale: el final del domingo para el que se eligió. */
    until?: number;
}

/**
 * El final del domingo para el que se elige. Un domingo, ese mismo día; otro
 * día, el domingo que viene. Así una elección del jueves no sobrevive al
 * domingo siguiente (revisión adversarial: con 10 días, sí).
 */
export function pinExpiry(now: Date): number {
    const daysToSunday = (7 - now.getDay()) % 7;
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysToSunday, 23, 59, 59, 999).getTime();
}

/**
 * Elegir a mano un sermón para este domingo: lo hace «Cambiar» en el inicio y
 * «Predicar este domingo» en Planes. Una sola forma de armar la elección.
 */
export function pinFor(sermon: { id: string; timesPreached: number }, at: Date): PinnedNext {
    return { sermonId: sermon.id, preachedAtPin: sermon.timesPreached, pinnedAt: at.getTime(), until: pinExpiry(at) };
}

/** Dos documentos del mismo sermón: el mismo, una versión, o la copia publicada de un borrador. */
export function sameSermon(a: NextCandidate, b: NextCandidate): boolean {
    const root = (s: NextCandidate) => s.versionOf ?? s.sourceSermonId ?? s.id;
    return a.id === b.id || root(a) === root(b) || root(a) === b.id || root(b) === a.id;
}

/**
 * Lo elegido a mano, si sigue valiendo. Se busca en la lista y, si no está,
 * en `pool` (las semanas de TODOS los planes): la lista agrupada puede
 * mostrar otra copia del mismo sermón —la del maletín sin red, o una versión
 * enlazada por otro campo— y la elección se perdía en silencio (revisión
 * adversarial); como último recurso, otra copia de la misma cadena. Se
 * prefiere la copia elegida: su contador de predicaciones es el que se
 * comparó al elegir.
 */
export function pinnedStillValid<T extends NextCandidate>(
    pin: PinnedNext | null,
    sermons: readonly T[],
    now: number,
    pool: readonly T[] = [],
): T | null {
    if (!pin) return null;
    const until = pin.until ?? pinExpiry(new Date(pin.pinnedAt));
    if (now > until) return null;
    const elegido: NextCandidate = { id: pin.sermonId, timesPreached: pin.preachedAtPin };
    const sermon =
        sermons.find((s) => s.id === pin.sermonId) ??
        pool.find((s) => s.id === pin.sermonId) ??
        // Otra copia de la misma cadena (la elegida era el borrador o la raíz).
        sermons.find((s) => sameSermon(s, elegido));
    if (!sermon || sermon.timesPreached > pin.preachedAtPin) return null;
    return sermon;
}

/**
 * El sermón con fecha de predicación de hoy a seis días, el más cercano,
 * que no se predicó desde su fecha.
 */
export function scheduledThisWeek<T extends NextCandidate>(sermons: readonly T[], now: number): T | null {
    const hoy = localDayFrom(new Date(now));
    const fin = localDayFrom(new Date(now), 6);
    let elegido: { s: T; dia: string } | null = null;
    for (const s of sermons) {
        const dia = storedDay(s.scheduledDate);
        if (!dia || dia < hoy || dia > fin) continue;
        // Predicado desde su fecha en CUALQUIER copia del mismo sermón: sin
        // red puede estar la guardada y la del plan (revisión adversarial).
        const predicado = sermons.some((o) => sameSermon(o, s) && (storedDay(o.lastPreachedAt) ?? '') >= dia);
        if (predicado) continue;
        if (!elegido || dia < elegido.dia) elegido = { s, dia };
    }
    return elegido?.s ?? null;
}

export type NextChoice<T> =
    | { kind: 'sermon'; sermon: T; pinned: boolean }
    /** El plan dice qué toca, pero todavía no está escrito. */
    | { kind: 'unwritten' }
    | null;

export function pickNextSermon<T extends NextCandidate>(
    sermons: readonly T[],
    /** Lo que toca en el plan, si hay plan con algo por delante. */
    plan: { sermon?: T } | null,
    pin: PinnedNext | null,
    now: number,
    /** Sermones de semanas del plan que ya pasaron: no son «lo que viene». */
    planPast: readonly T[] = [],
    /** Dónde más buscar lo elegido a mano (`pinnedStillValid`). */
    pinPool: readonly T[] = [],
): NextChoice<T> {
    const pinned = pinnedStillValid(pin, sermons, now, pinPool);
    if (pinned) return { kind: 'sermon', sermon: pinned, pinned: true };
    const agendado = scheduledThisWeek(sermons, now);
    if (agendado) return { kind: 'sermon', sermon: agendado, pinned: false };
    if (plan) return plan.sermon ? { kind: 'sermon', sermon: plan.sermon, pinned: false } : { kind: 'unwritten' };
    const candidates = sermons.filter((s) => !planPast.some((p) => sameSermon(p, s)));
    const byAge = [...candidates].sort((a, b) => (a.publishedAt?.getTime() ?? 0) - (b.publishedAt?.getTime() ?? 0));
    const sermon = byAge.find((s) => s.timesPreached === 0) ?? byAge[byAge.length - 1];
    return sermon ? { kind: 'sermon', sermon, pinned: false } : null;
}

/** Una semana del plan, con lo que importa para elegir qué se predica. */
export interface BoardWeek<T> {
    id: string;
    scheduledDate?: Date;
    sermon?: T;
}

/**
 * Lo que ofrece el inicio, a partir de los publicados y del plan en curso.
 * Vivía dentro de la pantalla de inicio; Planes necesita la MISMA respuesta
 * para marcar la semana de este domingo, y dos cálculos terminan dando dos
 * respuestas.
 */
export function nextFromBoard<T extends NextCandidate, W extends BoardWeek<T>>(
    recent: readonly T[],
    plan: { items: readonly W[]; next: W | null } | null,
    pin: PinnedNext | null,
    now: number,
    /** Los sermones de las semanas de TODOS los planes: lo elegido desde Planes se encuentra aunque no sea del plan en curso. */
    pinPool: readonly T[] = [],
): { choice: NextChoice<T>; plannedWeek: W | undefined } {
    const items = plan?.items ?? [];
    // Los del plan también: su copia puede no ser la que muestra la lista
    // agrupada, y lo elegido desde el plan tiene que encontrarse.
    const planSermons = items.flatMap((item) => (item.sermon ? [item.sermon] : []));
    const candidates = [...recent, ...planSermons.filter((p) => !recent.some((r) => r.id === p.id))];
    const today = calendarDay(new Date(now));
    const planPast = items
        .filter((item) => item.sermon && item.scheduledDate && calendarDay(item.scheduledDate) < today)
        .flatMap((item) => (item.sermon ? [item.sermon] : []));
    const choice = pickNextSermon(candidates, plan?.next ? { sermon: plan.next.sermon } : null, pin, now, planPast, pinPool);
    const next = choice?.kind === 'sermon' ? choice.sermon : undefined;
    const plannedWeek = next ? items.find((item) => item.sermon && sameSermon(item.sermon, next)) : undefined;
    return { choice, plannedWeek };
}

/**
 * La semana de un plan que el inicio está ofreciendo, si es de este plan.
 * `unwrittenWeekId`: la semana sin escribir que ofrece el inicio, sólo si este
 * es el plan en curso (los ids de semana se repiten entre planes).
 */
export function offeredWeekIn<T extends NextCandidate>(
    items: readonly BoardWeek<T>[],
    choice: NextChoice<T>,
    unwrittenWeekId: string | null,
): string | null {
    if (choice?.kind === 'sermon') {
        return items.find((item) => item.sermon && sameSermon(item.sermon, choice.sermon))?.id ?? null;
    }
    if (choice?.kind === 'unwritten' && unwrittenWeekId) {
        return items.some((item) => item.id === unwrittenWeekId) ? unwrittenWeekId : null;
    }
    return null;
}
