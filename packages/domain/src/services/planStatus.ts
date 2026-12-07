/**
 * En qué punto está un plan de predicación, DEDUCIDO de lo que ya pasó.
 *
 * POR QUÉ NO ES UN CAMPO. Un estado guardado hay que mantenerlo: alguien tiene
 * que marcar el plan como activo, y otro alguien acordarse de cerrarlo cuando
 * termina. En la práctica nadie lo hace, y entonces la app muestra como activo
 * un plan que terminó en marzo. Un plan está activo porque se está predicando
 * —eso ya está registrado en cada sermón— así que el estado se calcula y no
 * puede quedar viejo.
 *
 * Consecuencia deseada: marcar un sermón como predicado cierra el plan solo
 * cuando era el último, y ninguna pantalla necesita enterarse.
 */

export type PlanStatus =
    /** Se está predicando: hay algo predicado, o ya empezó por calendario. */
    | 'active'
    /** Armado y todavía sin empezar. */
    | 'upcoming'
    /** Todos sus sermones se predicaron. */
    | 'finished'
    /** Sin sermones: existe el plan y no hay qué predicar. */
    | 'empty';

export interface PlanItemState {
    /** Orden dentro del plan. */
    week: number;
    scheduledDate?: Date | undefined;
    /** Hay un sermón terminado detrás de esta semana. */
    ready: boolean;
    preached: boolean;
}

export function planStatus(items: PlanItemState[], now: Date = new Date()): PlanStatus {
    if (!items.length) return 'empty';
    if (items.every((item) => item.preached)) return 'finished';
    const today = localDay(now);
    // Por calendario: si todo lo que falta tenía fecha y ya pasó, la serie se
    // predicó aunque no se haya registrado. Si no, quedaba «activa» para
    // siempre y tapaba al plan siguiente (revisión adversarial).
    const pending = items.filter((item) => !item.preached);
    if (pending.every((item) => item.scheduledDate && calendarDay(item.scheduledDate) < today)) return 'finished';
    const started =
        items.some((item) => item.preached) ||
        items.some((item) => item.scheduledDate && calendarDay(item.scheduledDate) <= today);
    return started ? 'active' : 'upcoming';
}

/**
 * El orden en que se van a predicar: por fecha cuando la hay, por semana
 * cuando no.
 *
 * Las dos claves conviven porque el planificador no siempre agenda: un plan
 * puede tener las ocho semanas numeradas y ninguna fecha, y ahí el número ES
 * el orden.
 */
export function planOrder(a: PlanItemState, b: PlanItemState): number {
    const aDate = a.scheduledDate?.getTime();
    const bDate = b.scheduledDate?.getTime();
    if (aDate !== undefined && bDate !== undefined) return aDate - bDate;
    if (aDate !== undefined) return -1;
    if (bDate !== undefined) return 1;
    return a.week - b.week;
}

/**
 * Lo próximo del plan: el primero sin predicar, en orden de predicación.
 *
 * NO es "el último creado" ni "el más reciente". Un pastor que escribe cuatro
 * sermones de una serie en una tarde publica el cuarto al final, y el que le
 * toca predicar el domingo es el primero.
 */
export function nextInPlan<T extends PlanItemState>(items: T[]): T | null {
    const pending = items.filter((item) => !item.preached).sort(planOrder);
    return pending[0] ?? null;
}

/**
 * El día de calendario de una fecha, como número comparable (AAAAMMDD).
 *
 * El planificador guarda las fechas como MEDIANOCHE UTC
 * (`new Date('2026-09-06')`): en Chile eso es el sábado a las 21:00, y el
 * domingo de mañana la semana de hoy parecía pasada. Una fecha a medianoche
 * UTC exacta es una fecha SIN hora y se lee en UTC; cualquier otra, en la
 * hora local del dispositivo.
 */
export function calendarDay(date: Date): number {
    const dateOnly =
        date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0 && date.getUTCMilliseconds() === 0;
    return dateOnly
        ? date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate()
        : date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

/** Hoy, como día de calendario LOCAL (`now` es la hora del dispositivo). */
const localDay = (now: Date) => now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();

/**
 * Lo que TOCA predicar, por calendario (fase «Atril: tinta y lectura»).
 *
 * `nextInPlan` toma el primero sin predicar, y «predicado» sólo lo sabe la
 * app si el pastor lo registró al salir del atril. El fundador predicó cuatro
 * semanas sin registrarlas y el inicio le seguía ofreciendo la segunda.
 *
 * Si el plan tiene fechas, manda el calendario: el primero sin predicar cuya
 * fecha es hoy o después. Lo que quedó atrás sin registrar ya pasó: no es lo
 * que se predica el domingo. Si ya no queda nada por delante, sólo lo que no
 * tiene fecha. Un plan sin ninguna fecha (flexible) sigue la regla de siempre.
 */
export function nextByCalendar<T extends PlanItemState>(items: T[], now: Date = new Date()): T | null {
    const today = localDay(now);
    const pending = items.filter((item) => !item.preached);
    const upcoming = pending
        .filter((item) => item.scheduledDate && calendarDay(item.scheduledDate) >= today)
        .sort(planOrder);
    if (upcoming[0]) return upcoming[0];
    // Sin nada por delante en el calendario: lo que queda sin fecha, si hay.
    // Lo fechado que quedó atrás ya pasó; ofrecerlo era la semana 2 para
    // siempre (revisión adversarial).
    const undated = pending.filter((item) => !item.scheduledDate);
    if (pending.some((item) => item.scheduledDate)) return nextInPlan(undated);
    return nextInPlan(items);
}

/**
 * El primer día por delante (hoy incluido) de un plan, entre las semanas sin
 * predicar que tienen fecha, como AAAAMMDD; `null` si no tiene ninguna.
 */
export function firstPendingDay(items: readonly PlanItemState[], now: Date = new Date()): number | null {
    const today = localDay(now);
    let first: number | null = null;
    for (const item of items) {
        if (item.preached || !item.scheduledDate) continue;
        const day = calendarDay(item.scheduledDate);
        if (day >= today && (first === null || day < first)) first = day;
    }
    return first;
}

/** Con qué se ordenan los planes por empezar. */
export interface UpcomingPlanPriority<T> {
    /** Las semanas del plan, para saber cuándo empieza. */
    itemsOf: (plan: T) => readonly PlanItemState[];
    /** La actividad en milisegundos (la última edición o la creación). */
    activityOf?: (plan: T) => number;
    now?: Date;
}

/**
 * El orden de los planes por empezar: PRIMERO EL QUE EMPIEZA ANTES. Un plan
 * con fecha va antes que uno sin fechas, y entre dos con fecha, el de la
 * fecha más cercana (el que arranca el domingo 14 antes que el de marzo,
 * aunque el de marzo se haya armado ayer: revisión adversarial). La
 * actividad más reciente sólo desempata, y decide entre planes sin fechas.
 */
export function compareUpcomingPlans<T>(a: T, b: T, { itemsOf, activityOf, now = new Date() }: UpcomingPlanPriority<T>): number {
    const da = firstPendingDay(itemsOf(a), now);
    const db = firstPendingDay(itemsOf(b), now);
    if (da !== null && db !== null && da !== db) return da - db;
    if ((da === null) !== (db === null)) return da === null ? 1 : -1;
    return (activityOf?.(b) ?? 0) - (activityOf?.(a) ?? 0);
}

/**
 * El plan que la app debe mostrar: el activo; si no hay, el que está por
 * empezar. Los terminados no compiten — su lugar es el archivo.
 *
 * ENTRE LOS QUE ESTÁN POR EMPEZAR, EL QUE EMPIEZA ANTES (`compareUpcomingPlans`).
 * Antes ganaba el primero que devolvía la base, y la base los ordena por
 * fecha de inicio DESCENDENTE: con dos planes armados, el inicio mostraba el
 * que empieza en marzo (fundador, 2026-12-07). Sin `priority` se respeta el
 * orden recibido, como antes; en empate total, también.
 */
export function pickCurrentPlan<T>(
    plans: T[],
    statusOf: (plan: T) => PlanStatus,
    priority?: UpcomingPlanPriority<T>,
): T | null {
    const active = plans.find((plan) => statusOf(plan) === 'active');
    if (active) return active;
    const upcoming = plans.filter((plan) => statusOf(plan) === 'upcoming');
    if (!priority) return upcoming[0] ?? null;
    // `sort` es estable: en empate queda el orden recibido.
    return [...upcoming].sort((a, b) => compareUpcomingPlans(a, b, priority))[0] ?? null;
}
