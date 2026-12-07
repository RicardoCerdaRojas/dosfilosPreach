import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { storedDay } from '@dosfilos/domain';

import { toFirestoreLog } from '@/data/repositories/preachingLogMapping';
import { ASK_WINDOW_DAYS, preachedAsk, preachedLogDate, quickPreachingLog, weekActions, weekMarker } from '../planWeek';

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

describe('«¿La predicaste el domingo?» en el inicio', () => {
    const sem = (id: string, iso: string | null, extra: { preached?: boolean; sermon?: { id: string } | null } = {}) => ({
        id,
        week: Number(id.slice(1)),
        scheduledDate: iso ? guardada(iso) : undefined,
        preached: extra.preached ?? false,
        sermon: extra.sermon === null ? undefined : (extra.sermon ?? { id: `s-${id}` }),
    });
    const jonas = {
        id: 'jonas',
        items: [sem('w1', '2026-11-29', { preached: true }), sem('w2', '2026-12-06'), sem('w3', '2026-12-13')],
    };

    it('pregunta por la última semana que ya pasó y no está registrada', () => {
        const ask = preachedAsk([jonas], lunes(), []);
        expect(ask?.week.id).toBe('w2');
        expect(ask?.plan.id).toBe('jonas');
        expect(ask?.key).toBe('jonas/w2/20261206');
    });

    it('el domingo mismo todavía no pregunta: se predica más tarde', () => {
        expect(preachedAsk([jonas], new Date(2026, 11, 6, 20), [])).toBeNull();
    });

    it('con la última registrada no pregunta por las anteriores (no es un interrogatorio)', () => {
        const alDia = { id: 'p', items: [sem('w1', '2026-11-29'), sem('w2', '2026-12-06', { preached: true })] };
        expect(preachedAsk([alDia], lunes(), [])).toBeNull();
    });

    it('«No» no vuelve a preguntar por esa semana; si la semana cambia de fecha, sí', () => {
        expect(preachedAsk([jonas], lunes(), ['jonas/w2/20261206'])).toBeNull();
        expect(preachedAsk([jonas], lunes(), ['jonas/w2/20261129'])?.week.id).toBe('w2');
    });

    it('sin sermón publicado no pregunta: no hay dónde registrar', () => {
        const sinEscribir = { id: 'p', items: [sem('w1', '2026-12-06', { sermon: null })] };
        expect(preachedAsk([sinEscribir], lunes(), [])).toBeNull();
    });

    it(`más de ${ASK_WINDOW_DAYS} días atrás ya no es una pregunta`, () => {
        const viejo = { id: 'p', items: [sem('w1', '2026-11-22')] };
        const justo = { id: 'p', items: [sem('w1', '2026-11-23')] };
        expect(preachedAsk([viejo], lunes(), [])).toBeNull();
        expect(preachedAsk([justo], lunes(), [])?.week.id).toBe('w1');
    });

    it('sin fechas no hay qué preguntar (eso se resuelve con «Ya la prediqué» en Planes)', () => {
        const flexible = { id: 'p', items: [sem('w1', null), sem('w2', null)] };
        expect(preachedAsk([flexible], lunes(), [])).toBeNull();
    });

    it('el plan en curso primero; si no tiene pregunta, el siguiente (la última semana la cierra el calendario)', () => {
        const terminado = { id: 'fin', items: [sem('w5', '2026-12-06')] };
        const enCurso = { id: 'curso', items: [sem('w1', '2026-12-06'), sem('w2', '2026-12-13')] };
        expect(preachedAsk([enCurso, terminado], lunes(), [])?.plan.id).toBe('curso');
        expect(preachedAsk([enCurso, terminado], lunes(), ['curso/w1/20261206'])?.plan.id).toBe('fin');
    });
});
