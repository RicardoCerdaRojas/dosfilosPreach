import { describe, expect, it } from '@jest/globals';
import { defaultTargetMinutes } from '@dosfilos/domain';

import { AUTO_BRIEFCASE_MAX, briefcaseTargets, pendingSaves, scheduledWithin } from '../autoBriefcase';
import { localDate, minutesSeconds, sermonPrep } from '../sermonPrep';
import { appendRehearsal, MAX_REHEARSALS, type Rehearsal } from '@/data/offline/rehearsals';

const palabras = (n: number) => Array.from({ length: n }, () => 'palabra').join(' ');
const CONTENIDO = `${palabras(200)}\n\n## Uno\n\n${palabras(1200)}\n\n## Dos\n\n${palabras(600)}`;
const APERTURA = 'Apertura';

describe('PREPARAR SIN OLVIDOS: el detalle dice lo mismo que el púlpito', () => {
    it('sin duración elegida, la del texto; los movimientos se reparten por palabras', () => {
        const p = sermonPrep({ sermonId: 's', content: CONTENIDO, budgetOverrides: {}, openingTitle: APERTURA });
        expect(p.targetMinutes).toBe(defaultTargetMinutes(CONTENIDO));
        expect(p.chosen).toBe(false);
        expect(p.movements.map((m) => m.title)).toEqual([APERTURA, 'Uno', 'Dos']);
        expect(p.movements[1]!.minutes).toBeGreaterThan(p.movements[2]!.minutes);
        expect(p.lastRehearsal).toBeNull();
        expect(p.preachDay).toBeNull();
    });

    it('la duración elegida y un movimiento fijado a mano mandan (clave «sermón|slug», como el atril)', () => {
        const base = sermonPrep({ sermonId: 's', content: CONTENIDO, budgetOverrides: {}, openingTitle: APERTURA });
        const slugUno = base.movements[1]!.slug;
        const p = sermonPrep({ sermonId: 's', content: CONTENIDO, fixedMinutes: 40, budgetOverrides: { [`s|${slugUno}`]: 600, [`otro|${slugUno}`]: 60 }, openingTitle: APERTURA });
        expect(p).toMatchObject({ targetMinutes: 40, chosen: true });
        expect(p.movements[1]!.minutes).toBe(10);
    });

    it('la fecha de predicación sin hora no se corre un día; el último ensayo es el primero de la lista', () => {
        const p = sermonPrep({
            sermonId: 's',
            content: CONTENIDO,
            scheduledDate: new Date('2026-12-13T00:00:00Z'),
            budgetOverrides: {},
            rehearsals: [{ totalSeconds: 1930, at: '2026-12-12T20:00:00Z' }, { totalSeconds: 2400, at: '2026-12-05T20:00:00Z' }],
            openingTitle: APERTURA,
        });
        expect(p.preachDay).toBe('2026-12-13');
        expect(localDate(p.preachDay!).getDate()).toBe(13);
        expect(p.lastRehearsal).toEqual({ totalSeconds: 1930, at: '2026-12-12T20:00:00Z' });
        expect(minutesSeconds(1930)).toBe('32:10');
        expect(minutesSeconds(-3)).toBe('0:00');
    });
});

describe('PREPARAR SIN OLVIDOS: ensayos guardados', () => {
    const ensayo = (n: number): Rehearsal => ({ at: `2026-12-0${n}T10:00:00Z`, totalSeconds: n, budgetSeconds: 0, rows: [] });
    it('el nuevo primero, y solo los últimos cinco', () => {
        let lista: Rehearsal[] = [];
        for (let i = 1; i <= 7; i += 1) lista = appendRehearsal(lista, ensayo(i));
        expect(lista).toHaveLength(MAX_REHEARSALS);
        expect(lista.map((r) => r.totalSeconds)).toEqual([7, 6, 5, 4, 3]);
    });
});

describe('PREPARAR SIN OLVIDOS: qué se guarda solo sin conexión', () => {
    const s = (id: string, updatedAt?: string) => ({ id, title: id, ...(updatedAt ? { updatedAt: new Date(updatedAt) } : {}) });

    it('el del inicio, los de esta semana y dos del plan; sin repetir y con tope', () => {
        expect(briefcaseTargets({ next: s('a'), thisWeek: [s('a'), s('b')], planUpcoming: [s('c'), s('d'), s('e')] }).map((x) => x.id)).toEqual(['a', 'b', 'c', 'd']);
        const muchos = briefcaseTargets({ next: null, thisWeek: ['1', '2', '3', '4', '5', '6'].map((i) => s(i)), planUpcoming: [] });
        expect(muchos).toHaveLength(AUTO_BRIEFCASE_MAX);
    });

    it('falta en el maletín, o la copia es de una versión anterior del sermón', () => {
        // La versión del sermón GUARDADO, no la hora del iPad.
        const guardados = new Map([
            ['viejo', new Date('2026-12-01T10:00:00Z')],
            ['al-dia', new Date('2026-12-03T10:00:00Z')],
            ['sin-fecha', new Date('2026-12-01T10:00:00Z')],
        ]);
        const pendientes = pendingSaves([s('nuevo'), s('viejo', '2026-12-03T10:00:00Z'), s('al-dia', '2026-12-03T10:00:00Z'), s('sin-fecha')], guardados);
        expect(pendientes.map((x) => x.id)).toEqual(['nuevo', 'viejo']);
    });
});

describe('PREPARAR SIN OLVIDOS: los que tienen fecha esta semana', () => {
    it('de hoy a siete días, con el día de calendario del plan (medianoche UTC)', () => {
        const ahora = new Date(2026, 11, 7, 22, 0); // lunes 7, 22:00 local
        const con = (id: string, d?: Date) => ({ id, scheduledDate: d });
        const lista = [
            con('ayer', new Date(Date.UTC(2026, 11, 6))),
            con('hoy', new Date(Date.UTC(2026, 11, 7))),
            con('domingo', new Date(Date.UTC(2026, 11, 13))),
            con('en-siete', new Date(Date.UTC(2026, 11, 14))),
            con('en-ocho', new Date(Date.UTC(2026, 11, 15))),
            con('sin-fecha'),
        ];
        expect(scheduledWithin(lista, ahora).map((s) => s.id)).toEqual(['hoy', 'domingo', 'en-siete']);
    });
});
