import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { storedDay } from '@dosfilos/domain';

import { toFirestoreLog } from '@/data/repositories/preachingLogMapping';
import { preachedLogDate, quickPreachingLog, weekActions, weekMarker } from '../planWeek';

// Lunes 7 de diciembre de 2026, 10:00 hora local. El domingo anterior es el
// 6; el que viene, el 13.
const lunes = () => new Date(2026, 11, 7, 10, 0);
// Como guarda el planificador: medianoche UTC.
const guardada = (iso: string) => new Date(iso);

describe('el registro de «Ya la prediqué»', () => {
    it('tiene la misma forma que «Marcar como predicado»: sin lugar, sin duración, sin campos de más', () => {
        const at = lunes();
        expect(quickPreachingLog(at)).toEqual({ date: at, location: '', durationMinutes: 0 });
        // Lo que viaja a Firestore: sin notas ni ocasión (arrayRemove compara el mapa entero).
        expect(Object.keys(toFirestoreLog(quickPreachingLog(at))).sort()).toEqual(['date', 'durationMinutes', 'location']);
    });
});

describe('la fecha del registro, en Chile', () => {
    const tzAntes = process.env.TZ;
    beforeAll(() => {
        process.env.TZ = 'America/Santiago';
    });
    afterAll(() => {
        process.env.TZ = tzAntes;
    });

    it('REGRESIÓN: la semana del domingo 6 que ya pasó se registra el domingo 6, no hoy', () => {
        const fecha = preachedLogDate(guardada('2026-12-06'), lunes());
        expect(storedDay(fecha)).toBe('2026-12-06');
        // Al mediodía local: leída en hora local, sigue siendo el domingo.
        expect([fecha.getDate(), fecha.getDay(), fecha.getHours()]).toEqual([6, 0, 12]);
    });

    it('sin fecha, con fecha hoy o por delante (se adelantó), ahora', () => {
        const ahora = lunes();
        expect(preachedLogDate(undefined, ahora)).toBe(ahora);
        expect(preachedLogDate(guardada('2026-12-07'), ahora)).toBe(ahora);
        expect(preachedLogDate(guardada('2026-12-13'), ahora)).toBe(ahora);
    });

    it('el domingo a las 22:00 de Chile (ya lunes en UTC) la semana del domingo es de hoy, no del pasado', () => {
        const domingoNoche = new Date(2026, 11, 6, 22, 0);
        expect(domingoNoche.getUTCDate()).toBe(7);
        expect(preachedLogDate(guardada('2026-12-06'), domingoNoche)).toBe(domingoNoche);
    });
});

describe('cómo se marca la semana destacada', () => {
    it('lo que el inicio no ofrece es «Lo que sigue», aunque tenga fecha este domingo', () => {
        expect(weekMarker(guardada('2026-12-13'), lunes(), false, false)).toBe('next');
        expect(weekMarker(undefined, lunes(), false, false)).toBe('next');
    });

    it('lo que ofrece el inicio: elegido a mano o sin fecha, «Este domingo»', () => {
        expect(weekMarker(undefined, lunes(), true, false)).toBe('this_sunday');
        // Elegido a mano vale para este domingo aunque su fecha fuera otra.
        expect(weekMarker(guardada('2026-11-29'), lunes(), true, true)).toBe('this_sunday');
    });

    it('con fecha: hoy, el domingo que viene, o más adelante', () => {
        expect(weekMarker(guardada('2026-12-07'), lunes(), true, false)).toBe('today');
        expect(weekMarker(guardada('2026-12-13'), lunes(), true, false)).toBe('this_sunday');
        // Miércoles de esta semana: no es «Este domingo».
        expect(weekMarker(guardada('2026-12-09'), lunes(), true, false)).toBe('next');
        // Un plan que empieza en enero: no es «Este domingo».
        expect(weekMarker(guardada('2027-01-03'), lunes(), true, false)).toBe('next');
        expect(weekMarker(guardada('2026-12-20'), lunes(), true, false)).toBe('next');
    });
});

describe('los botones de una semana', () => {
    const semana = { hasSermon: true, preached: false, focus: false, offered: false };

    it('UN SOLO PRINCIPAL: el atril relleno sólo en la semana destacada', () => {
        expect(weekActions({ ...semana, focus: true }).pulpit).toBe('primary');
        expect(weekActions(semana).pulpit).toBe('secondary');
    });

    it('sin predicar: se puede dar por predicada y elegir para este domingo', () => {
        expect(weekActions(semana)).toEqual({ pulpit: 'secondary', read: true, markPreached: true, pinThisSunday: true });
    });

    it('la que el inicio ya ofrece no se vuelve a elegir', () => {
        expect(weekActions({ ...semana, focus: true, offered: true }).pinThisSunday).toBe(false);
        expect(weekActions({ ...semana, focus: true, offered: true }).markPreached).toBe(true);
    });

    it('ya predicada: ni «Ya la prediqué» ni «Predicar este domingo» (se deshace desde el aviso)', () => {
        const a = weekActions({ ...semana, preached: true });
        expect([a.markPreached, a.pinThisSunday, a.read]).toEqual([false, false, true]);
    });

    it('sin sermón publicado no hay botones: no hay qué abrir ni dónde registrar', () => {
        expect(weekActions({ ...semana, hasSermon: false, focus: true })).toEqual({
            pulpit: null,
            read: false,
            markPreached: false,
            pinThisSunday: false,
        });
    });
});
