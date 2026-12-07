import { estimateSpokenMinutes } from './movementBudget';

/**
 * El reloj del púlpito (A4 de la fase Púlpito premium).
 *
 * Antes era un `setInterval` que sumaba un segundo por tick. Tres defectos que
 * un pastor nota el domingo:
 * - Bloquear la pantalla o pasar a otra app detiene el intervalo: el reloj
 *   perdía los minutos en que el sistema lo dormía.
 * - Si el sistema mataba la app, se perdían el tiempo y el lugar.
 * - Cambiar la duración ponía el reloj en cero a mitad del sermón.
 *
 * Ahora el reloj es ESTADO + reloj de pared: guarda desde cuándo corre y
 * cuánto acumuló, y el tiempo se CALCULA contra `now`. El intervalo sólo
 * vuelve a pintar; si se duerme, al despertar el número es el correcto. El
 * estado es JSON plano, así que se guarda y se recupera tal cual.
 *
 * Todo en milisegundos; las pantallas muestran segundos.
 */
export interface PreachClock {
    running: boolean;
    /** Tiempo de los tramos ya cerrados. */
    accumulatedMs: number;
    /** Inicio del tramo en curso (reloj de pared), si corre. */
    runningSince: number | null;
    /** Movimiento que se está leyendo: a él se le carga el tiempo. */
    slug: string | null;
    /** Desde cuándo se le carga al movimiento actual, si corre. */
    slugSince: number | null;
    /** Tiempo cerrado por movimiento. */
    spentMs: Record<string, number>;
    /** Avisos ya dados: no se repiten. */
    cuesFired: string[];
}

export function newClock(slug: string | null = null): PreachClock {
    return { running: false, accumulatedMs: 0, runningSince: null, slug, slugSince: null, spentMs: {}, cuesFired: [] };
}

/** Un tramo de pared; si el reloj del sistema retrocede, cuenta cero. */
const span = (from: number | null, now: number) => (from === null ? 0 : Math.max(0, now - from));

export function startClock(clock: PreachClock, now: number): PreachClock {
    if (clock.running) return clock;
    return { ...clock, running: true, runningSince: now, slugSince: now };
}

export function pauseClock(clock: PreachClock, now: number): PreachClock {
    if (!clock.running) return clock;
    return {
        ...clock,
        running: false,
        accumulatedMs: clock.accumulatedMs + span(clock.runningSince, now),
        runningSince: null,
        spentMs: chargeSlug(clock, now),
        slugSince: null,
    };
}

/** Pasar a otro movimiento: lo corrido hasta acá se le carga al anterior. */
export function moveClockTo(clock: PreachClock, slug: string, now: number): PreachClock {
    if (clock.slug === slug) return clock;
    if (!clock.running) return { ...clock, slug };
    return { ...clock, spentMs: chargeSlug(clock, now), slug, slugSince: now };
}

function chargeSlug(clock: PreachClock, now: number): Record<string, number> {
    if (!clock.slug || !clock.running) return clock.spentMs;
    return { ...clock.spentMs, [clock.slug]: (clock.spentMs[clock.slug] ?? 0) + span(clock.slugSince, now) };
}

export function elapsedMs(clock: PreachClock, now: number): number {
    return clock.accumulatedMs + (clock.running ? span(clock.runningSince, now) : 0);
}

/** Segundos por movimiento, contando el tramo abierto: lo que pide el informe. */
export function spentSeconds(clock: PreachClock, now: number): Record<string, number> {
    const charged = chargeSlug(clock, now);
    return Object.fromEntries(Object.entries(charged).map(([slug, ms]) => [slug, Math.round(ms / 1000)]));
}

/** Al 80 % del objetivo. */
export const EIGHTY_PERCENT_CUE = 'eighty';
/** Faltan cinco minutos (C7). Sólo si el sermón dura más de diez. */
export const FIVE_MINUTES_CUE = 'five-left';
/** Se acabó el tiempo del sermón (2026-12-07: antes no había aviso al llegar). */
export const TIME_UP_CUE = 'time-up';
/** Un movimiento se pasó de su presupuesto (C7): uno por movimiento. */
export const overrunCue = (slug: string) => `overrun:${slug}`;
/** A un movimiento le queda poco (2026-12-07): uno por movimiento. */
export const nearCue = (slug: string) => `near:${slug}`;

/**
 * Cómo va el tiempo, en tres estados que la pantalla pinta igual en todos
 * lados (el número, su fondo y el aviso): bien, cerca del límite, pasado.
 */
export type TimeLevel = 'ok' | 'near' | 'over';

/**
 * El sermón: cerca al 80 % o a 5 minutos del final (si dura más de diez);
 * pasado al llegar al objetivo.
 */
export function sermonLevel(elapsedSeconds: number, targetSeconds: number): TimeLevel {
    if (targetSeconds <= 0) return 'ok';
    if (elapsedSeconds >= targetSeconds) return 'over';
    if (elapsedSeconds >= targetSeconds * 0.8) return 'near';
    if (targetSeconds > 600 && targetSeconds - elapsedSeconds <= 300) return 'near';
    return 'ok';
}

/**
 * Lo que se avisa antes del final de un movimiento: un quinto de su tiempo,
 * al menos medio minuto. Un movimiento de menos de un minuto y medio no avisa
 * antes: el aviso llegaría casi al entrar.
 */
export const SECTION_NEAR_MIN_BUDGET = 90;
export function sectionNearSeconds(budgetSeconds: number): number {
    return Math.max(30, Math.round(budgetSeconds * 0.2));
}

/** Un movimiento, por el tiempo que se le dedicó (no por el horario). */
export function sectionLevel(spentSeconds: number, budgetSeconds: number): TimeLevel {
    if (budgetSeconds <= 0) return 'ok';
    if (spentSeconds > budgetSeconds) return 'over';
    if (budgetSeconds >= SECTION_NEAR_MIN_BUDGET && budgetSeconds - spentSeconds <= sectionNearSeconds(budgetSeconds)) {
        return 'near';
    }
    return 'ok';
}

/**
 * Avisos que tocan ahora y no se dieron todavía:
 * - el sermón al 80 %, a los 5 minutos del final (si dura más de 10) y al
 *   llegar al objetivo;
 * - el movimiento que se está leyendo cerca de su límite y pasado, una vez
 *   cada uno por movimiento.
 * Los mismos umbrales que `sermonLevel` y `sectionLevel`: el aviso y el
 * color del número no se contradicen.
 */
export function dueCues(
    clock: PreachClock,
    now: number,
    targetSeconds: number,
    budgets: ReadonlyArray<{ slug: string; seconds: number }> = [],
): string[] {
    const due: string[] = [];
    const fired = new Set(clock.cuesFired);
    const elapsed = elapsedMs(clock, now) / 1000;
    const push = (cue: string) => {
        if (!fired.has(cue)) due.push(cue);
    };
    if (targetSeconds > 0 && elapsed >= targetSeconds * 0.8) push(EIGHTY_PERCENT_CUE);
    if (targetSeconds > 600 && targetSeconds - elapsed <= 300) push(FIVE_MINUTES_CUE);
    if (targetSeconds > 0 && elapsed >= targetSeconds) push(TIME_UP_CUE);
    if (clock.running && clock.slug) {
        const budget = budgets.find((b) => b.slug === clock.slug);
        const spent = spentSeconds(clock, now)[clock.slug] ?? 0;
        const level = budget ? sectionLevel(spent, budget.seconds) : 'ok';
        if (level === 'over') push(overrunCue(clock.slug));
        // Pasado sin haber avisado «cerca» (se entró tarde): sólo el de pasado.
        else if (level === 'near') push(nearCue(clock.slug));
    }
    return due;
}

/**
 * Los avisos del SERMÓN cuya condición dejó de cumplirse vuelven a armarse.
 * Si el pastor corre la hora de término o alarga la duración después de «se
 * acabó el tiempo», el aviso tiene que volver a darse cuando llegue la nueva
 * hora (revisión adversarial, 2026-12-07). Los de movimiento no: su tiempo
 * no retrocede.
 */
export function rearmSermonCues(clock: PreachClock, now: number, targetSeconds: number): PreachClock {
    const elapsed = elapsedMs(clock, now) / 1000;
    const stale = new Set<string>();
    if (!(targetSeconds > 0 && elapsed >= targetSeconds * 0.8)) stale.add(EIGHTY_PERCENT_CUE);
    if (!(targetSeconds > 600 && targetSeconds - elapsed <= 300)) stale.add(FIVE_MINUTES_CUE);
    if (!(targetSeconds > 0 && elapsed >= targetSeconds)) stale.add(TIME_UP_CUE);
    const kept = clock.cuesFired.filter((cue) => !stale.has(cue));
    return kept.length === clock.cuesFired.length ? clock : { ...clock, cuesFired: kept };
}

/**
 * La duración que resulta de una HORA DE TÉRMINO (C7): lo predicado más lo que
 * queda hasta esa hora. El culto no empieza a horario y el pastor no decide
 * cuándo sube: «termino a las 11:45» es lo que de verdad sabe. Nunca menos de
 * un minuto.
 */
export function targetSecondsUntil(clock: PreachClock, now: number, endAt: number): number {
    return Math.max(60, Math.round(elapsedMs(clock, now) / 1000 + (endAt - now) / 1000));
}

const FIVE_MIN_MS = 5 * 60 * 1000;

/**
 * La hora de término que se le propone al pastor al encenderla (C7): ahora más
 * lo que le queda del objetivo, llevada al próximo múltiplo de 5 minutos del
 * reloj de pared — «a las 11:45», no «a las 11:43:20».
 */
export function suggestedEndAt(now: number, remainingSeconds: number): number {
    const raw = now + Math.max(60, remainingSeconds) * 1000;
    return Math.ceil(raw / FIVE_MIN_MS) * FIVE_MIN_MS;
}

/**
 * Correr la hora de término de a 5 minutos. Nunca queda antes del próximo
 * minuto: una hora ya pasada no es un objetivo, es un error de toque.
 */
export function shiftEndAt(endAt: number, deltaMinutes: number, now: number): number {
    const floor = Math.ceil((now + 60 * 1000) / 60000) * 60000;
    return Math.max(floor, endAt + deltaMinutes * 60 * 1000);
}

export function markCues(clock: PreachClock, cues: string[]): PreachClock {
    if (!cues.length) return clock;
    return { ...clock, cuesFired: [...new Set([...clock.cuesFired, ...cues])] };
}

/**
 * Duración objetivo por defecto: la del texto, no 30 fijos.
 *
 * La estimación de palabras se lleva al múltiplo de 5 más cercano —los
 * pastores piensan el culto en tramos así— y se acota entre 10 y 60. Sin
 * texto, 30.
 */
export function defaultTargetMinutes(content: string): number {
    const estimate = estimateSpokenMinutes(content);
    if (!estimate) return 30;
    return Math.min(60, Math.max(10, Math.round(estimate / 5) * 5));
}

/** Las duraciones que ofrece el atril de entrada. */
export const BASE_TARGET_OPTIONS = [20, 25, 30, 35, 40, 45] as const;

/**
 * Las opciones de duración, con la vigente SIEMPRE incluida. La duración por
 * defecto sale del texto (10 a 60) y la hoja ofrecía sólo 20-45: un sermón de
 * 55 no marcaba ninguna y, si el pastor cambiaba a 45, ya no podía volver
 * (revisión adversarial de A4).
 */
export function targetMinuteOptions(current: number): number[] {
    return [...new Set([...BASE_TARGET_OPTIONS, current])].sort((a, b) => a - b);
}
