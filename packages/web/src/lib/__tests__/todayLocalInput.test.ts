import { describe, expect, it } from 'vitest';
import { parseLocalDate, todayLocalInput } from '../dateUtils';

describe('fecha de predicación: el día local (revisión 2026-11-30)', () => {
    it('REGRESIÓN: de noche propone HOY, no el día UTC', () => {
        expect(todayLocalInput(new Date(2026, 10, 29, 23, 30))).toBe('2026-11-29');
        expect(todayLocalInput(new Date(2026, 0, 5, 0, 5))).toBe('2026-01-05');
    });

    it('ida y vuelta con el campo de fecha da el mismo día', () => {
        const d = parseLocalDate(todayLocalInput(new Date(2026, 10, 29, 22)))!;
        expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 10, 29]);
    });
});
