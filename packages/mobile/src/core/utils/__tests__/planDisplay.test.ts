import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import { orderPlansForList, planActivity, planDateLabel, planDay, planItemTitle, seriesProgressCount } from '../planDisplay';

describe('el plan dicho igual en todas partes', () => {
    it('REGRESIÓN: la semana escrita con otro título se llama como el sermón escrito', () => {
        const semana = { title: 'Lágrimas en el Jardín: Dios Consuela en el Dolor de la Muerte' };
        expect(planItemTitle({ ...semana, sermon: { title: 'Cuando la Muerte No Tiene la Última Palabra' } })).toBe('Cuando la Muerte No Tiene la Última Palabra');
        expect(planItemTitle(semana)).toBe(semana.title);
        expect(planItemTitle({ ...semana, sermon: { title: '  ' } })).toBe(semana.title);
    });

    it('REGRESIÓN: con plan, la serie cuenta como el plan (0 de 5, no 0 de 2)', () => {
        const publicados = [{ timesPreached: 0 }, { timesPreached: 0 }];
        const plan = { id: 'muerte', preachedCount: 0, items: [1, 2, 3, 4, 5] };
        expect(seriesProgressCount('muerte', publicados, plan)).toEqual({ done: 0, total: 5 });
        expect(seriesProgressCount('muerte', publicados, { ...plan, preachedCount: 2 })).toEqual({ done: 2, total: 5 });
    });

    it('sin plan de esa serie (u otro plan, o plan vacío), cuenta los sermones publicados predicados', () => {
        const publicados = [{ timesPreached: 2 }, { timesPreached: 0 }, { timesPreached: 1 }];
        expect(seriesProgressCount('jonas', publicados, null)).toEqual({ done: 2, total: 3 });
        expect(seriesProgressCount('jonas', publicados, { id: 'otra', preachedCount: 1, items: [1] })).toEqual({ done: 2, total: 3 });
        expect(seriesProgressCount('jonas', publicados, { id: 'jonas', preachedCount: 0, items: [] })).toEqual({ done: 2, total: 3 });
    });
});

describe('qué plan va primero', () => {
    const d = (iso: string) => new Date(iso);

    it('la actividad es la última edición, o la creación si no hay edición', () => {
        expect(planActivity({ updatedAt: d('2026-12-01'), createdAt: d('2026-11-01') })).toBe(d('2026-12-01').getTime());
        expect(planActivity({ createdAt: d('2026-11-01') })).toBe(d('2026-11-01').getTime());
        expect(planActivity({ updatedAt: d('2026-10-01'), createdAt: d('2026-11-01') })).toBe(d('2026-11-01').getTime());
        expect(planActivity({})).toBe(0);
    });

    const semanas = (...fechas: string[]) => fechas.map((f, i) => ({ week: i + 1, scheduledDate: d(f), ready: true, preached: false }));
    // Lunes 7 de diciembre de 2026.
    const LUNES = new Date(2026, 11, 7, 10);

    it('por estado; entre los que vienen, el que empieza antes y, sin fechas, el último tocado (como el inicio)', () => {
        const plans = [
            { id: 'cerrado', status: 'finished' as const, items: [], updatedAt: d('2026-12-05') },
            { id: 'marzo', status: 'upcoming' as const, items: semanas('2027-03-07'), updatedAt: d('2026-12-06') },
            { id: 'vacio', status: 'empty' as const, items: [] },
            { id: 'flexible', status: 'upcoming' as const, items: [], updatedAt: d('2026-12-06') },
            { id: 'dic', status: 'upcoming' as const, items: semanas('2026-12-14'), updatedAt: d('2026-10-01') },
            { id: 'viejo', status: 'upcoming' as const, items: [], updatedAt: d('2026-01-01') },
            { id: 'curso', status: 'active' as const, items: [], updatedAt: d('2026-01-01') },
        ];
        expect(orderPlansForList(plans, LUNES).map((p) => p.id)).toEqual(['curso', 'dic', 'marzo', 'flexible', 'viejo', 'vacio', 'cerrado']);
    });

    it('entre activos o terminados se respeta el orden recibido', () => {
        const plans = [
            { id: 'a', status: 'active' as const, items: [], updatedAt: d('2026-01-01') },
            { id: 'b', status: 'active' as const, items: [], updatedAt: d('2026-12-01') },
        ];
        expect(orderPlansForList(plans, LUNES).map((p) => p.id)).toEqual(['a', 'b']);
    });
});

describe('el día de una semana del plan, en Chile', () => {
    const tzAntes = process.env.TZ;
    beforeAll(() => {
        process.env.TZ = 'America/Santiago';
    });
    afterAll(() => {
        process.env.TZ = tzAntes;
    });

    it('la zona horaria de la prueba es de verdad la de Chile (sin esto la prueba no prueba nada)', () => {
        // Medianoche UTC del 29, leída en hora local, es el sábado 28 a las 21:00.
        expect(new Date('2026-11-29').getDate()).toBe(28);
    });

    it('REGRESIÓN: la semana guardada para el domingo 29 dice domingo 29, no sábado 28', () => {
        const guardada = new Date('2026-11-29'); // como la guarda el planificador
        const dia = planDay(guardada);
        expect([dia.getFullYear(), dia.getMonth() + 1, dia.getDate(), dia.getDay()]).toEqual([2026, 11, 29, 0]);
        expect(planDateLabel(guardada, 'es')).toMatch(/^29 /);
        expect(planDateLabel(guardada, 'en')).toMatch(/29/);
    });

    it('una fecha CON hora vale su día local (el 30 a las 22:00 de Chile es el 1 en UTC)', () => {
        const conHora = new Date(2026, 10, 30, 22, 0);
        expect(conHora.getUTCDate()).toBe(1);
        expect(planDay(conHora).getDate()).toBe(30);
    });

    it('planDay es la medianoche local de ese día', () => {
        const dia = planDay(new Date('2026-12-07'));
        expect([dia.getHours(), dia.getMinutes(), dia.getDate()]).toEqual([0, 0, 7]);
    });
});
