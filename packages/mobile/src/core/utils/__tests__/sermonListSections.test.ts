import { describe, expect, it } from '@jest/globals';

import type { SermonListGroup, SermonSummary } from '@/domain/models/sermon.model';
import { sermonListDay, sermonListSections } from '../sermonListSections';

const s = (id: string, over: Partial<SermonSummary> = {}): SermonSummary => ({
    id,
    title: `Sermón ${id}`,
    status: 'published',
    bibleReferences: [],
    tags: [],
    hasContent: true,
    timesPreached: 0,
    ...over,
});
// Domingo 6 de diciembre de 2026, 10:00 (hora local).
const HOY = new Date(2026, 11, 6, 10);
const local = (m: number, d: number) => new Date(2026, m, d, 12);
// Como guarda la web en Chile: medianoche local.
const fecha = (d: number) => new Date(Date.UTC(2026, 11, d, 3));

const ids = (xs: SermonSummary[]) => xs.map((x) => x.id);

describe('lista de sermones de la tablet (T2)', () => {
    const groups: SermonListGroup[] = [
        {
            seriesId: 'jonas',
            seriesTitle: 'Profetas menores',
            sermons: [s('jonas-1', { publishedAt: local(9, 1) }), s('jonas-4', { publishedAt: local(10, 20), bibleReferences: ['Jonás 4:1-11'] })],
        },
        {
            seriesId: null,
            seriesTitle: null,
            sermons: [
                s('esdras', { publishedAt: local(11, 6), scheduledDate: fecha(6), title: 'El Dios que tiene la última palabra' }),
                s('viejo', { publishedAt: local(2, 1), tags: ['oración'] }),
                s('jueves', { publishedAt: local(11, 1), scheduledDate: fecha(10) }),
                s('pasado', { publishedAt: local(11, 2), scheduledDate: fecha(1) }),
            ],
        },
    ];

    it('REGRESIÓN: el sermón sin plan con fecha de hoy va arriba, en «Esta semana»; «Sin plan» ya no va al final', () => {
        const { week, all } = sermonListSections(groups, HOY, '');
        expect(ids(week)).toEqual(['esdras', 'jueves']);
        // Todos juntos, del día más reciente al más antiguo (predicación o, si no, publicación).
        expect(ids(all)).toEqual(['pasado', 'jonas-4', 'jonas-1', 'viejo']);
    });

    it('el día de la tarjeta: la fecha de predicación; si no tiene, la de publicación', () => {
        expect(sermonListDay(s('a', { scheduledDate: fecha(6), publishedAt: local(0, 1) }))).toBe('2026-12-06');
        expect(sermonListDay(s('b', { publishedAt: local(0, 1) }))).toBe('2026-01-01');
        expect(sermonListDay(s('c'))).toBeNull();
    });

    it('busca sin acentos, por palabras, pasajes, etiquetas y el nombre del plan', () => {
        expect(ids(sermonListSections(groups, HOY, 'profetas').all)).toEqual(['jonas-4', 'jonas-1']);
        expect(ids(sermonListSections(groups, HOY, 'ultima palabra').week)).toEqual(['esdras']);
        expect(ids(sermonListSections(groups, HOY, 'oracion').all)).toEqual(['viejo']);
        expect(ids(sermonListSections(groups, HOY, 'jonás 4').all)).toEqual(['jonas-4']);
    });

    it('el nombre del plan de cada sermón, para la tarjeta', () => {
        const { seriesTitleOf } = sermonListSections(groups, HOY, '');
        expect(seriesTitleOf.get('jonas-1')).toBe('Profetas menores');
        expect(seriesTitleOf.has('esdras')).toBe(false);
    });
});
