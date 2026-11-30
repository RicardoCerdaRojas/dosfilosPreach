import { describe, it, expect } from 'vitest';
import { samePreachingLog } from '../entities/Sermon';

const base = { date: new Date(2026, 10, 29, 11), location: 'Central', durationMinutes: 40 };

describe('el mismo registro de predicación (fase 5.2)', () => {
    it('todo igual: mismo; vacíos ausentes o en blanco valen lo mismo', () => {
        expect(samePreachingLog(base, { ...base })).toBe(true);
        expect(samePreachingLog({ ...base, notes: '' }, base)).toBe(true);
    });
    it('cualquier diferencia: otro', () => {
        expect(samePreachingLog(base, { ...base, date: new Date(2026, 10, 29, 12) })).toBe(false);
        expect(samePreachingLog(base, { ...base, location: 'Retiro' })).toBe(false);
        expect(samePreachingLog(base, { ...base, durationMinutes: 41 })).toBe(false);
        expect(samePreachingLog(base, { ...base, notes: 'x' })).toBe(false);
        expect(samePreachingLog(base, { ...base, occasion: 'Jóvenes' })).toBe(false);
    });
});
