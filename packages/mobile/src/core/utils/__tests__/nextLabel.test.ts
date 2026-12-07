import { describe, expect, it } from '@jest/globals';

import { dayLabel, nextCardLabel } from '../nextLabel';

// La «traducción» de la prueba: la clave y sus variables, para ver qué se eligió.
const t = (key: string, options?: Record<string, unknown>) => (options ? `${key} ${JSON.stringify(options)}` : key);
// Lunes 7 de diciembre de 2026.
const NOW = new Date(2026, 11, 7, 10).getTime();
const JONAS = { week: 1, total: 5, planTitle: 'Jonás' };

describe('el rótulo de lo que se predica', () => {
    it('REGRESIÓN: un plan sin fechas dice la semana CON su plan («Semana 1 de 5 · Jonás»), no «Semana 1» suelta', () => {
        expect(nextCardLabel(t, 'es', NOW, { planWeek: JONAS, pinned: false })).toBe(
            'home:next_week_of_plan {"week":1,"total":5,"plan":"Jonás"}',
        );
    });

    it('lo elegido a mano manda; con fecha, el día; sin plan ni fecha, «Lo próximo»', () => {
        expect(nextCardLabel(t, 'es', NOW, { planWeek: JONAS, date: new Date('2026-12-13'), pinned: true })).toBe('home:next_chosen');
        expect(nextCardLabel(t, 'es', NOW, { planWeek: JONAS, date: new Date('2026-12-13'), pinned: false })).toMatch(
            /^home:next_this_sunday/,
        );
        expect(nextCardLabel(t, 'es', NOW, { pinned: false })).toBe('home:next_to_preach');
    });

    it('el día: hoy, este domingo, uno que pasó, o más adelante', () => {
        expect(dayLabel(t, 'es', NOW, new Date('2026-12-07'))).toMatch(/^home:next_today/);
        expect(dayLabel(t, 'es', NOW, new Date('2026-12-13'))).toMatch(/^home:next_this_sunday/);
        expect(dayLabel(t, 'es', NOW, new Date('2026-12-06'))).toMatch(/^home:next_past/);
        // Miércoles de esta semana y un domingo a dos semanas: «Para el».
        expect(dayLabel(t, 'es', NOW, new Date('2026-12-09'))).toMatch(/^home:next_on/);
        expect(dayLabel(t, 'es', NOW, new Date('2026-12-20'))).toMatch(/^home:next_on/);
    });
});
