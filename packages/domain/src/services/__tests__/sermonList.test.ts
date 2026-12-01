import { describe, it, expect } from 'vitest';
import {
    isHiddenFromSermonList,
    isStudyInProgress,
    normalizeSearchText,
    sermonMatchesSearch,
    storedDay,
    localDayFrom,
    sermonGaps,
    sortSermonList,
    sermonsThisWeek,
    isPreached,
    sermonYear,
    type SermonListItem,
} from '../sermonList';

const s = (o: Partial<SermonListItem> & { id: string }): SermonListItem => ({
    status: 'published',
    title: 'Un sermón cualquiera',
    bibleReferences: ['Jonás 1:1-3'],
    tags: [],
    updatedAt: new Date(2026, 10, 1),
    ...o,
});

// Lunes 30 de noviembre de 2026, 10:00 hora local.
const HOY = new Date(2026, 10, 30, 10, 0, 0);
const dia = (d: number, m = 10, h = 12) => new Date(2026, m, d, h);

describe('búsqueda por libro (revisión de la fase 6)', () => {
    it('«Salmos» encuentra «Salmo 23» y «Sal 23»; «Psalms» también', () => {
        const uno = { id: 'a', title: 'El buen pastor', bibleReferences: ['Salmo 23'], tags: [] } as never;
        const dos = { id: 'b', title: 'Otro', bibleReferences: ['Sal 23'], tags: [] } as never;
        expect(sermonMatchesSearch(uno, 'salmos')).toBe(true);
        expect(sermonMatchesSearch(dos, 'Salmos 23')).toBe(true);
        expect(sermonMatchesSearch(uno, 'psalms')).toBe(true);
        expect(sermonMatchesSearch(uno, 'juan')).toBe(false);
    });
});

describe('qué se ve en la lista (fase 3.7)', () => {
    it('working nunca; publicado y archivado siempre', () => {
        expect(isHiddenFromSermonList(s({ id: 'a', status: 'working' }), false)).toBe(true);
        expect(isHiddenFromSermonList(s({ id: 'b', status: 'published', wizardProgress: { currentStep: 1 } as never }), false)).toBe(false);
        expect(isHiddenFromSermonList(s({ id: 'c', status: 'archived', wizardProgress: { currentStep: 1 } as never, hasContent: false }), false)).toBe(false);
    });

    it('el borrador del asistente SIN texto se esconde; con texto se ve', () => {
        const wp = { currentStep: 2 } as never;
        expect(isHiddenFromSermonList(s({ id: 'a', status: 'draft', wizardProgress: wp, hasContent: false }), false)).toBe(true);
        expect(isHiddenFromSermonList(s({ id: 'b', status: 'draft', wizardProgress: wp, hasContent: true }), false)).toBe(false);
        expect(isHiddenFromSermonList(s({ id: 'c', status: 'draft', hasContent: false }), false)).toBe(false);
        // Copia vieja (antes de unificar): se ve.
        expect(isHiddenFromSermonList(s({ id: 'd', status: 'draft', wizardProgress: wp, sourceSermonId: 'x', hasContent: false }), false)).toBe(false);
    });

    it('REGRESIÓN (revisión): un borrador sin texto con estudio en curso no sale también en Sermones', () => {
        const x = s({ id: 'a', status: 'draft', hasContent: false });
        expect(isStudyInProgress(x, true)).toBe(true);
        expect(isHiddenFromSermonList(x, true)).toBe(true);
        expect(isHiddenFromSermonList(x, false)).toBe(false);
        // Con texto, aunque tenga semilla, es un sermón.
        expect(isHiddenFromSermonList(s({ id: 'b', status: 'draft', hasContent: true }), true)).toBe(false);
    });

    it('estudio en curso: semilla, borrador y sin texto', () => {
        expect(isStudyInProgress(s({ id: 'a', status: 'draft', hasContent: false }), true)).toBe(true);
        expect(isStudyInProgress(s({ id: 'a', status: 'draft', hasContent: false }), false)).toBe(false);
        expect(isStudyInProgress(s({ id: 'a', status: 'draft', hasContent: true }), true)).toBe(false);
        expect(isStudyInProgress(s({ id: 'a', status: 'working', hasContent: false }), true)).toBe(false);
        expect(isStudyInProgress(s({ id: 'a', status: 'published', hasContent: false }), true)).toBe(false);
    });
});

describe('búsqueda (fase 3.3)', () => {
    it('sin acentos ni mayúsculas', () => {
        expect(normalizeSearchText('  JONÁS   y la Compasión ')).toBe('jonas y la compasion');
    });

    it('busca en título, pasaje, etiquetas, pasaje del estudio y lo extra', () => {
        const x = s({ id: 'a', title: 'El Dios que persigue', bibleReferences: ['Jonás 1:1-3'], tags: ['Misericordia'], wizardProgress: { passage: 'Juan 3:16' } as never });
        expect(sermonMatchesSearch(x, 'persigue')).toBe(true);
        expect(sermonMatchesSearch(x, 'jonas')).toBe(true);
        expect(sermonMatchesSearch(x, 'misericordia')).toBe(true);
        expect(sermonMatchesSearch(x, 'juan 3')).toBe(true);
        expect(sermonMatchesSearch(x, 'profetas menores', ['Serie: Profetas menores'])).toBe(true);
        expect(sermonMatchesSearch(x, 'romanos')).toBe(false);
    });

    it('cada palabra tiene que estar; la vacía encuentra todo', () => {
        const x = s({ id: 'a', title: 'La gracia que enoja', bibleReferences: ['Jonás 4:1-4'] });
        expect(sermonMatchesSearch(x, 'gracia jonas')).toBe(true);
        expect(sermonMatchesSearch(x, 'gracia romanos')).toBe(false);
        expect(sermonMatchesSearch(x, '   ')).toBe(true);
    });

    it('una palabra no se arma con el final de un campo y el comienzo de otro', () => {
        const x = s({ id: 'a', title: 'Fe', bibleReferences: ['Lucas 1'], tags: [] });
        expect(sermonMatchesSearch(x, 'felucas')).toBe(false);
    });
});

describe('días guardados (fase 3.1)', () => {
    it('medianoche UTC exacta = fecha sin hora: vale su día UTC', () => {
        expect(storedDay(new Date(Date.UTC(2026, 11, 6)))).toBe('2026-12-06');
    });
    it('cualquier otra hora vale su día local', () => {
        expect(storedDay(new Date(2026, 11, 6, 0, 0))).toBe('2026-12-06');
        expect(storedDay(new Date(2026, 11, 6, 23, 59))).toBe('2026-12-06');
    });
    it('vacía o inválida = sin día', () => {
        expect(storedDay(undefined)).toBeNull();
        expect(storedDay(null)).toBeNull();
        expect(storedDay(new Date('x'))).toBeNull();
    });
    it('hoy y los días siguientes, cruzando el mes', () => {
        expect(localDayFrom(HOY)).toBe('2026-11-30');
        expect(localDayFrom(HOY, 6)).toBe('2026-12-06');
    });
});

describe('qué falta (fase 3.4)', () => {
    it('archivado: nada', () => {
        expect(sermonGaps(s({ id: 'a', status: 'archived', bibleReferences: [] }), HOY)).toEqual([]);
    });
    it('borrador sin pasaje ni fecha', () => {
        expect(sermonGaps(s({ id: 'a', status: 'draft', bibleReferences: ['  '] }), HOY)).toEqual(['noPassage', 'noDate']);
    });
    it('a un publicado sin fecha no se le pide fecha', () => {
        expect(sermonGaps(s({ id: 'a', status: 'published' }), HOY)).toEqual([]);
    });
    it('fecha pasada y sin predicación registrada', () => {
        expect(sermonGaps(s({ id: 'a', scheduledDate: dia(29) }), HOY)).toEqual(['notRegistered']);
        expect(sermonGaps(s({ id: 'a', scheduledDate: dia(29), timesPreached: 1, lastPreachedAt: dia(29, 10, 20) }), HOY)).toEqual([]);
        // Predicado ANTES de la fecha nueva: la de ahora no se registró.
        expect(sermonGaps(s({ id: 'a', scheduledDate: dia(29), timesPreached: 1, lastPreachedAt: dia(1, 5) }), HOY)).toEqual(['notRegistered']);
        // Con el historial completo (detalle) también vale.
        expect(sermonGaps(s({ id: 'a', scheduledDate: dia(29), preachingHistory: [{ date: dia(29), location: '', durationMinutes: 30 }] }), HOY)).toEqual([]);
    });
    it('hoy y lo que viene no se avisa', () => {
        expect(sermonGaps(s({ id: 'a', scheduledDate: dia(30, 10, 8) }), HOY)).toEqual([]);
        expect(sermonGaps(s({ id: 'a', scheduledDate: dia(6, 11) }), HOY)).toEqual([]);
    });
});

describe('orden y semana (fase 3.1)', () => {
    const lista = [
        s({ id: 'viejo', updatedAt: dia(1) }),
        s({ id: 'reciente', updatedAt: dia(29) }),
        s({ id: 'domingo', scheduledDate: new Date(Date.UTC(2026, 11, 6)), updatedAt: dia(2) }),
        s({ id: 'hoy', scheduledDate: dia(30, 10, 8), updatedAt: dia(3) }),
        s({ id: 'pasado', scheduledDate: dia(22), updatedAt: dia(4) }),
        s({ id: 'lejos', scheduledDate: dia(20, 11), updatedAt: dia(5) }),
        s({ id: 'archivado', status: 'archived', scheduledDate: dia(2, 11), updatedAt: dia(6) }),
        s({ id: 'lunes', scheduledDate: dia(7, 11), updatedAt: dia(0, 9) }),
    ];

    it('recientes: por última edición', () => {
        expect(sortSermonList(lista, 'recent', HOY).map((x) => x.id)).toEqual(['reciente', 'archivado', 'lejos', 'pasado', 'hoy', 'domingo', 'viejo', 'lunes']);
    });

    it('próximos: lo que viene primero, en orden; después el resto por edición', () => {
        expect(sortSermonList(lista, 'upcoming', HOY).map((x) => x.id)).toEqual(['hoy', 'archivado', 'domingo', 'lunes', 'lejos', 'reciente', 'pasado', 'viejo']);
    });

    it('no cambia la lista original', () => {
        const ids = lista.map((x) => x.id);
        sortSermonList(lista, 'upcoming', HOY);
        expect(lista.map((x) => x.id)).toEqual(ids);
    });

    it('esta semana: hoy hasta seis días más (el séptimo ya no), sin archivados ni pasados', () => {
        expect(sermonsThisWeek(lista, HOY).map((x) => x.id)).toEqual(['hoy', 'domingo']);
    });
});

describe('archivo de años (fase 6.2)', () => {
    it('predicado: por la cuenta, la última fecha o el historial', () => {
        expect(isPreached(s({ id: 'a' }))).toBe(false);
        expect(isPreached(s({ id: 'a', timesPreached: 2 }))).toBe(true);
        expect(isPreached(s({ id: 'a', lastPreachedAt: dia(1) }))).toBe(true);
        expect(isPreached(s({ id: 'a', preachingHistory: [{ date: dia(1), location: '', durationMinutes: 30 }] }))).toBe(true);
    });

    it('el año: última predicación, si no la fecha programada, si no la creación', () => {
        expect(sermonYear(s({ id: 'a', lastPreachedAt: new Date(2024, 5, 1), scheduledDate: new Date(2026, 1, 1), createdAt: new Date(2023, 0, 1) }))).toBe(2024);
        expect(sermonYear(s({ id: 'a', scheduledDate: new Date(Date.UTC(2027, 0, 1)), createdAt: new Date(2023, 0, 1) }))).toBe(2027);
        expect(sermonYear(s({ id: 'a', createdAt: new Date(2023, 6, 1) }))).toBe(2023);
        expect(sermonYear(s({ id: 'a' }))).toBeNull();
    });

    it('orden canónico: Génesis antes que Juan, Juan 3 antes que Juan 10; sin pasaje al final', () => {
        const lista = [
            s({ id: 'juan10', bibleReferences: ['Juan 10:1'] }),
            s({ id: 'sin', bibleReferences: [] }),
            s({ id: 'gen', bibleReferences: ['Génesis 1:1'] }),
            s({ id: 'juan3', bibleReferences: ['juan 3:16'] }),
        ];
        expect(sortSermonList(lista, 'canonical', HOY).map((x) => x.id)).toEqual(['gen', 'juan3', 'juan10', 'sin']);
    });
});
