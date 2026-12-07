import { describe, it, expect } from 'vitest';

import { calendarDay, firstPendingDay, nextByCalendar, nextInPlan, pickCurrentPlan, planStatus, type PlanItemState } from '../planStatus';

const item = (week: number, opts: Partial<PlanItemState> = {}): PlanItemState => ({
    week,
    ready: opts.ready ?? true,
    preached: opts.preached ?? false,
    scheduledDate: opts.scheduledDate,
});

const NOW = new Date('2026-08-29T12:00:00Z');

describe('planStatus', () => {
    it('sin sermones, el plan está vacío', () => {
        expect(planStatus([], NOW)).toBe('empty');
    });

    it('con todos predicados, terminado', () => {
        expect(planStatus([item(1, { preached: true }), item(2, { preached: true })], NOW)).toBe(
            'finished',
        );
    });

    it('con uno predicado, activo — aunque falten los demás', () => {
        expect(planStatus([item(1, { preached: true }), item(2)], NOW)).toBe('active');
    });

    it('sin nada predicado pero con una fecha ya pasada y otra por delante, activo', () => {
        expect(
            planStatus(
                [item(1, { scheduledDate: new Date('2026-08-23') }), item(2, { scheduledDate: new Date('2026-09-06') })],
                NOW,
            ),
        ).toBe('active');
    });

    it('sin nada predicado y con todas las fechas por delante, por empezar', () => {
        expect(planStatus([item(1, { scheduledDate: new Date('2026-09-06') })], NOW)).toBe(
            'upcoming',
        );
    });

    it('sin fechas y sin nada predicado, por empezar', () => {
        expect(planStatus([item(1), item(2)], NOW)).toBe('upcoming');
    });
});

describe('nextInPlan', () => {
    it('devuelve el primero SIN PREDICAR, no el último creado', () => {
        const items = [item(1, { preached: true }), item(2), item(3)];
        expect(nextInPlan(items)?.week).toBe(2);
    });

    it('ordena por fecha cuando la hay', () => {
        const items = [
            item(3, { scheduledDate: new Date('2026-09-06') }),
            item(1, { scheduledDate: new Date('2026-09-20') }),
        ];
        expect(nextInPlan(items)?.week).toBe(3);
    });

    it('cae al número de semana cuando el plan no tiene fechas', () => {
        expect(nextInPlan([item(4), item(2)])?.week).toBe(2);
    });

    it('un plan terminado no tiene próximo', () => {
        expect(nextInPlan([item(1, { preached: true })])).toBeNull();
    });

    it('lo que falta escribir TAMBIÉN es lo próximo: el orden no depende de que esté listo', () => {
        // Si el que sigue todavía no se escribió, es igual el que sigue — y la
        // interfaz tiene que poder decirlo en vez de saltearlo en silencio.
        const next = nextInPlan([item(1, { preached: true }), item(2, { ready: false }), item(3)]);
        expect(next?.week).toBe(2);
        expect(next?.ready).toBe(false);
    });
});

describe('pickCurrentPlan', () => {
    const status = (plan: { s: string }) => plan.s as ReturnType<typeof planStatus>;

    it('prefiere el activo sobre el que está por empezar', () => {
        const plans = [{ s: 'upcoming' }, { s: 'active' }];
        expect(pickCurrentPlan(plans, status)).toEqual({ s: 'active' });
    });

    it('sin activo, muestra el que está por empezar', () => {
        expect(pickCurrentPlan([{ s: 'finished' }, { s: 'upcoming' }], status)).toEqual({
            s: 'upcoming',
        });
    });

    it('si sólo hay terminados, no hay plan que mostrar', () => {
        expect(pickCurrentPlan([{ s: 'finished' }], status)).toBeNull();
    });

    describe('entre los que están por empezar, el que empieza antes', () => {
        type P = { id: string; s: string; at: number; dates: string[] };
        // Lunes 7 de diciembre de 2026.
        const LUNES = new Date(2026, 11, 7, 10);
        const priority = {
            itemsOf: (plan: P) => plan.dates.map((d, i) => item(i + 1, { scheduledDate: new Date(d) })),
            activityOf: (plan: P) => plan.at,
            now: LUNES,
        };
        const plan = (id: string, at: number, dates: string[] = [], s = 'upcoming'): P => ({ id, s, at, dates });

        it('REVISIÓN: el que empieza el domingo 14 (armado en octubre) gana al de marzo armado ayer', () => {
            const a = plan('dic', new Date('2026-10-01').getTime(), ['2026-12-14', '2026-12-21']);
            const b = plan('marzo', new Date('2026-12-06').getTime(), ['2027-03-01']);
            expect(pickCurrentPlan([b, a], status, priority)?.id).toBe('dic');
            expect(pickCurrentPlan([a, b], status, priority)?.id).toBe('dic');
        });

        it('uno con fecha gana a uno sin fechas, aunque el sin fechas sea más reciente', () => {
            const conFecha = plan('marzo', 1, ['2027-03-01']);
            const sinFecha = plan('flexible', 900);
            expect(pickCurrentPlan([sinFecha, conFecha], status, priority)?.id).toBe('marzo');
        });

        it('REGRESIÓN: entre planes sin fechas, el último tocado (no el primero que devuelve la base)', () => {
            const plans = [plan('viejo', 100), plan('recien-armado', 300), plan('otro', 200)];
            expect(pickCurrentPlan(plans, status, priority)?.id).toBe('recien-armado');
        });

        it('con la misma fecha de inicio desempata la actividad; en empate total, el orden recibido', () => {
            expect(pickCurrentPlan([plan('a', 1, ['2026-12-14']), plan('b', 2, ['2026-12-14'])], status, priority)?.id).toBe('b');
            expect(pickCurrentPlan([plan('a', 5, ['2026-12-14']), plan('b', 5, ['2026-12-14'])], status, priority)?.id).toBe('a');
            expect(pickCurrentPlan([plan('a', 5), plan('b', 9)], status)?.id).toBe('a');
        });

        it('el activo sigue mandando; terminados y vacíos no compiten', () => {
            const plans = [
                plan('nuevo', 900, ['2026-12-13']),
                plan('cerrado', 999, [], 'finished'),
                plan('vacio', 998, [], 'empty'),
                plan('en-curso', 1, [], 'active'),
            ];
            expect(pickCurrentPlan(plans, status, priority)?.id).toBe('en-curso');
            expect(pickCurrentPlan(plans.slice(1, 3), status, priority)).toBeNull();
        });

        it('cuenta el primer día por delante sin predicar: hoy sí, lo predicado o pasado no', () => {
            const items = [
                item(1, { scheduledDate: new Date('2026-11-29') }),
                item(2, { scheduledDate: new Date('2026-12-07'), preached: true }),
                item(3, { scheduledDate: new Date('2026-12-20') }),
                item(4, { scheduledDate: new Date('2026-12-13') }),
                item(5),
            ];
            expect(firstPendingDay(items, LUNES)).toBe(20261213);
            expect(firstPendingDay([item(1, { scheduledDate: new Date('2026-12-07') })], LUNES)).toBe(20261207);
            expect(firstPendingDay([item(1)], LUNES)).toBeNull();
        });
    });
});

describe('lo que toca este domingo, por calendario', () => {
    // Serie de Jonás: seis domingos desde el 6 de septiembre de 2026.
    const sunday = (day: number) => new Date(2026, 8, 6 + 7 * (day - 1), 10);
    const serie = (preached: number[]): (PlanItemState & { week: number })[] =>
        [1, 2, 3, 4, 5, 6].map((week) => ({
            week,
            scheduledDate: sunday(week),
            ready: true,
            preached: preached.includes(week),
        }));

    it('REGRESIÓN: las semanas predicadas sin registrar no se ofrecen; toca la del domingo', () => {
        // Hoy es el 4 de octubre: el domingo de la semana 5. Sólo la 1 está registrada.
        const today = new Date(2026, 9, 4, 8);
        expect(nextByCalendar(serie([1]), today)?.week).toBe(5);
        expect(nextInPlan(serie([1]))?.week).toBe(2);
    });

    it('un día de semana, toca la del domingo que viene', () => {
        expect(nextByCalendar(serie([1]), new Date(2026, 9, 7))?.week).toBe(6);
    });

    it('lo ya registrado no se ofrece aunque sea su fecha', () => {
        expect(nextByCalendar(serie([1, 5]), new Date(2026, 9, 4, 8))?.week).toBe(6);
    });

    it('sin fechas (plan flexible) vale el primero sin predicar; con todas pasadas, nada', () => {
        const flexible = serie([1]).map((i) => ({ ...i, scheduledDate: undefined }));
        expect(nextByCalendar(flexible, new Date(2026, 9, 4))?.week).toBe(2);
        // Con todas las fechas pasadas no se ofrece la semana 2 para siempre.
        expect(nextByCalendar(serie([1]), new Date(2027, 0, 1))).toBeNull();
    });
});

describe('día de calendario', () => {
    // Sólo discrimina donde la medianoche UTC es el día anterior (el CI corre
    // con TZ=America/Santiago). En otro huso, falla: no pasa a ciegas.
    it('corre en un huso al oeste de Greenwich', () => {
        expect(new Date('2026-10-04T00:00:00.000Z').getDate()).toBe(3);
    });

    it('REGRESIÓN: una fecha guardada a medianoche UTC es ese día, en cualquier huso', () => {
        // Así guarda el planificador «domingo 4 de octubre».
        expect(calendarDay(new Date('2026-10-04'))).toBe(20261004);
    });

    it('una fecha con hora es su día local', () => {
        expect(calendarDay(new Date(2026, 9, 4, 10, 30))).toBe(20261004);
    });

    it('medianoche UTC con milisegundos NO es una fecha sin hora (la misma regla que storedDay)', () => {
        // 00:00:00.500 UTC del 4 es el 3 a las 21:00 en un huso al oeste.
        expect(calendarDay(new Date('2026-10-04T00:00:00.500Z'))).toBe(20261003);
    });

    it('el domingo a medianoche UTC sigue siendo «hoy» el domingo por la mañana', () => {
        const items = [
            { week: 5, scheduledDate: new Date('2026-10-04'), ready: true, preached: false },
            { week: 6, scheduledDate: new Date('2026-10-11'), ready: true, preached: false },
        ];
        expect(nextByCalendar(items, new Date(2026, 9, 4, 8))?.week).toBe(5);
        expect(nextByCalendar(items, new Date(2026, 9, 4, 23, 59))?.week).toBe(5);
    });
});

describe('una serie predicada sin registrar termina por calendario', () => {
    const sunday = (week: number) => new Date(2026, 8, 6 + 7 * (week - 1), 10);
    const items = [1, 2, 3].map((week) => ({ week, scheduledDate: sunday(week), ready: true, preached: week === 1 }));

    it('REGRESIÓN: pasadas todas sus fechas, está terminada (no tapa al plan siguiente)', () => {
        expect(planStatus(items, new Date(2026, 10, 15))).toBe('finished');
    });

    it('mientras quede una fecha por delante, sigue activa', () => {
        expect(planStatus(items, new Date(2026, 8, 20, 8))).toBe('active');
    });

    it('lo que no tiene fecha la mantiene abierta', () => {
        const withUndated = [...items, { week: 4, scheduledDate: undefined, ready: true, preached: false }];
        expect(planStatus(withUndated, new Date(2026, 10, 15))).toBe('active');
        expect(nextByCalendar(withUndated, new Date(2026, 10, 15))?.week).toBe(4);
    });
});

describe('«empezó» también va por día de calendario', () => {
    it('una fecha sin hora para mañana no hace empezar el plan hoy a la noche', () => {
        // Mañana a medianoche UTC es hoy a las 21:00 en Chile.
        const items = [{ week: 1, scheduledDate: new Date('2026-10-05'), ready: true, preached: false }];
        expect(planStatus(items, new Date(2026, 9, 4, 22))).toBe('upcoming');
    });
});

