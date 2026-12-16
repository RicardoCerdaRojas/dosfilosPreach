import { describe, expect, it } from '@jest/globals';

import { RV1909Repository } from '@/data/repositories/bible/RV1909Repository';
import { ASVRepository } from '@/data/repositories/bible/ASVRepository';
import {
    passageFromMark,
    passageFromReference,
    passageLabel,
    passagePreview,
    readReferenceQuery,
    resolvePassage,
    type PassageLookup,
} from '../biblePassage';

/** Una versión de juguete: Juan con 21 capítulos de 30 versículos, nada más. */
const fake: PassageLookup = {
    bookIdFor: (canonical) => (canonical === 'JOH' ? 'jo' : null),
    chapterCount: (bookId) => (bookId === 'jo' ? 21 : 0),
    verseCount: (bookId, chapter) => (bookId === 'jo' && chapter <= 21 ? 30 : 0),
};

describe('readReferenceQuery — lo escrito en el buscador, leído como cita', () => {
    it.each([
        ['Sal 119:105', { book: 'PSA', chapter: 119, verse: 105, endVerse: undefined }],
        ['Juan 3:16-18', { book: 'JOH', chapter: 3, verse: 16, endVerse: 18 }],
        ['1 Co 13', { book: '1CO', chapter: 13, verse: undefined, endVerse: undefined }],
        ['Romanos 8', { book: 'ROM', chapter: 8, verse: undefined, endVerse: undefined }],
        ['Jon 2', { book: 'JON', chapter: 2, verse: undefined, endVerse: undefined }],
        ['Jud 3', { book: 'JUD', chapter: 1, verse: 3, endVerse: undefined }],
        ['Jueces 3', { book: 'JDG', chapter: 3, verse: undefined, endVerse: undefined }],
    ])('«%s»', (text, request) => {
        expect(readReferenceQuery(text)).toEqual({ request, bookOnly: false });
    });

    it('tolera lo que queda a medio escribir', () => {
        expect(readReferenceQuery('Juan 3:')?.request).toEqual({ book: 'JOH', chapter: 3, verse: undefined, endVerse: undefined });
        expect(readReferenceQuery('  Ro 8:28. ')?.request).toMatchObject({ book: 'ROM', chapter: 8, verse: 28 });
        expect(readReferenceQuery('Juan 3:16-')?.request).toMatchObject({ verse: 16, endVerse: undefined });
    });

    it('sólo el libro es un salto POSIBLE, no seguro', () => {
        expect(readReferenceQuery('Romanos')).toEqual({ request: { book: 'ROM', chapter: 1, verse: undefined, endVerse: undefined }, bookOnly: true });
        // El ordinal no cuenta como número del pasaje.
        expect(readReferenceQuery('1 Juan')?.bookOnly).toBe(true);
        expect(readReferenceQuery('1 Juan 4')?.bookOnly).toBe(false);
    });

    it('un rango al revés se queda con el primer versículo', () => {
        expect(readReferenceQuery('Juan 3:18-16')?.request).toMatchObject({ verse: 18, endVerse: undefined });
        expect(readReferenceQuery('Juan 3:16-16')?.request).toMatchObject({ verse: 16, endVerse: undefined });
    });

    it('lo que no es cita no es cita', () => {
        expect(readReferenceQuery('amor de Dios')).toBeNull();
        expect(readReferenceQuery('')).toBeNull();
        expect(readReferenceQuery('   ')).toBeNull();
        expect(readReferenceQuery('3:16')).toBeNull();
        expect(readReferenceQuery('Romanos 1-3')).toBeNull();
    });

    it('passageFromReference es la misma lectura', () => {
        expect(passageFromReference('Jonás 4:2')).toEqual({ book: 'JON', chapter: 4, verse: 2, endVerse: undefined });
        expect(passageFromReference('no es cita')).toBeNull();
    });
});

describe('passageFromMark — la versión de la marca dice cómo leer su libro', () => {
    it('RVR: `jn` es Jonás, no Juan', () => {
        expect(passageFromMark({ versionId: 'rvr1960', bookId: 'jn', chapter: 1, verse: 3 })).toEqual({ book: 'JON', chapter: 1, verse: 3 });
    });

    it('ASV: los libros van por número', () => {
        expect(passageFromMark({ versionId: 'asv', bookId: '43', chapter: 3, verse: 16 })).toEqual({ book: 'JOH', chapter: 3, verse: 16 });
    });
});

describe('resolvePassage — el pedido contra el texto de la versión', () => {
    it('un pasaje válido pasa entero', () => {
        expect(resolvePassage({ book: 'JOH', chapter: 3, verse: 16, endVerse: 18 }, fake)).toEqual({ bookId: 'jo', chapter: 3, verse: 16, endVerse: 18 });
    });

    it('sin versículo, el capítulo', () => {
        expect(resolvePassage({ book: 'JOH', chapter: 21 }, fake)).toEqual({ bookId: 'jo', chapter: 21 });
    });

    it('un capítulo que no existe no se abre', () => {
        expect(resolvePassage({ book: 'JOH', chapter: 22 }, fake)).toBeNull();
        expect(resolvePassage({ book: 'JOH', chapter: 0 }, fake)).toBeNull();
        expect(resolvePassage({ book: 'JOH', chapter: 2.5 }, fake)).toBeNull();
        expect(resolvePassage({ book: 'XXX', chapter: 1 }, fake)).toBeNull();
    });

    it('un libro que la versión no tiene no se abre, aunque el número calce', () => {
        // El repositorio real revienta con un id nulo: el corte tiene que
        // ocurrir antes de preguntarle cuántos capítulos tiene.
        const generous: PassageLookup = { bookIdFor: () => null, chapterCount: () => 50, verseCount: () => 30 };
        expect(resolvePassage({ book: 'JOH', chapter: 3 }, generous)).toBeNull();
    });

    it('un versículo de más degrada al capítulo', () => {
        expect(resolvePassage({ book: 'JOH', chapter: 3, verse: 31 }, fake)).toEqual({ bookId: 'jo', chapter: 3 });
        expect(resolvePassage({ book: 'JOH', chapter: 3, verse: 0 }, fake)).toEqual({ bookId: 'jo', chapter: 3 });
    });

    it('el último versículo existe', () => {
        expect(resolvePassage({ book: 'JOH', chapter: 3, verse: 30 }, fake)).toEqual({ bookId: 'jo', chapter: 3, verse: 30 });
    });

    it('un rango que se pasa del final se corta en el último', () => {
        expect(resolvePassage({ book: 'JOH', chapter: 3, verse: 28, endVerse: 40 }, fake)).toEqual({ bookId: 'jo', chapter: 3, verse: 28, endVerse: 30 });
        expect(resolvePassage({ book: 'JOH', chapter: 3, verse: 30, endVerse: 40 }, fake)).toEqual({ bookId: 'jo', chapter: 3, verse: 30 });
    });

    it('contra la Reina-Valera real: Salmo 119:105 y Jonás (no Juan)', () => {
        const repo = new RV1909Repository();
        const lookup: PassageLookup = {
            bookIdFor: (c) => repo.getBookIdForCanonical(c),
            chapterCount: (b) => repo.getChapterCount(b),
            verseCount: (b, c) => repo.getChapterContent(b, c)?.length ?? 0,
        };
        const sal = resolvePassage(readReferenceQuery('Sal 119:105')!.request, lookup);
        expect(sal).toEqual({ bookId: 'ps', chapter: 119, verse: 105 });
        expect(repo.getChapterContent('ps', 119)?.[104]).toMatch(/Lámpara es á mis pies/);
        expect(resolvePassage(readReferenceQuery('Jonás 2:1')!.request, lookup)?.bookId).toBe('jn');
        expect(resolvePassage(readReferenceQuery('Juan 3:16')!.request, lookup)?.bookId).toBe('jo');
    });

    it('contra la ASV: el mismo pedido abre su propio id', () => {
        const repo = new ASVRepository();
        const lookup: PassageLookup = {
            bookIdFor: (c) => repo.getBookIdForCanonical(c),
            chapterCount: (b) => repo.getChapterCount(b),
            verseCount: (b, c) => repo.getChapterContent(b, c)?.length ?? 0,
        };
        expect(resolvePassage({ book: 'JON', chapter: 2, verse: 1 }, lookup)).toEqual({ bookId: '32', chapter: 2, verse: 1 });
    });
});

describe('passagePreview — el pasaje a la vista antes de ir', () => {
    const verses = ['uno', 'dos', 'tres', 'cuatro'];

    it('los versículos pedidos', () => {
        expect(passagePreview(verses, { verse: 2 })).toBe('dos');
        expect(passagePreview(verses, { verse: 2, endVerse: 3 })).toBe('dos tres');
    });

    it('el capítulo entero se anticipa con su primer versículo', () => {
        expect(passagePreview(verses, {})).toBe('uno');
    });

    it('sin texto, nada', () => {
        expect(passagePreview(null, { verse: 1 })).toBe('');
        expect(passagePreview([], {})).toBe('');
    });
});

describe('passageLabel — la cita como clave del catálogo', () => {
    it('capítulo, versículo y rango', () => {
        expect(passageLabel('Juan', { chapter: 3 })).toEqual({ key: 'bible:passage_chapter', values: { book: 'Juan', chapter: 3 } });
        expect(passageLabel('Juan', { chapter: 3, verse: 16 })).toEqual({ key: 'bible:passage_verse', values: { book: 'Juan', chapter: 3, verse: 16 } });
        expect(passageLabel('Juan', { chapter: 3, verse: 16, endVerse: 18 })).toEqual({
            key: 'bible:passage_range',
            values: { book: 'Juan', chapter: 3, verse: 16, end: 18 },
        });
    });

    it('un rango vacío se nombra como versículo', () => {
        expect(passageLabel('Juan', { chapter: 3, verse: 16, endVerse: 16 }).key).toBe('bible:passage_verse');
        expect(passageLabel('Juan', { chapter: 3, verse: 16, endVerse: 15 }).key).toBe('bible:passage_verse');
    });
});
