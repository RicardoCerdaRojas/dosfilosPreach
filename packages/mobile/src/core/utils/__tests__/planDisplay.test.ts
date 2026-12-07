import { describe, expect, it } from '@jest/globals';

import { planItemTitle, seriesProgressCount } from '../planDisplay';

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
