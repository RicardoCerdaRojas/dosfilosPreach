import { describe, expect, it } from '@jest/globals';
import { BibleVersionFactory, catalogVersionId, verseTextFor } from '../BibleVersionFactory';
import { RV1909Repository } from '../RV1909Repository';
import { passageFromMark } from '@/core/utils/biblePassage';

/**
 * La Biblia en español de la app es la Reina-Valera 1909 (dominio público):
 * la RVR1960 tiene derechos y la app la llevaba entera adentro.
 */
describe('la Reina-Valera 1909 de la tablet', () => {
    const repo = new RV1909Repository();
    const todos = () =>
        repo.getBooks().flatMap((b) => Array.from({ length: b.chapters }, (_, c) => repo.getChapterContent(b.id, c + 1) ?? []));

    it('está entera: 66 libros, 1189 capítulos, 31.103 versículos', () => {
        expect(repo.getBooks()).toHaveLength(66);
        const capitulos = todos();
        expect(capitulos).toHaveLength(1189);
        expect(capitulos.reduce((n, c) => n + c.length, 0)).toBe(31103);
        expect(capitulos.every((c) => c.every((v) => v.trim().length > 0))).toBe(true);
    });

    it('es la 1909 y no la 1960', () => {
        expect(verseTextFor('Juan 3:16')).toBe(
            'Porque de tal manera amó Dios al mundo, que ha dado á su Hijo unigénito, para que todo aquel que en él cree, no se pierda, mas tenga vida eterna.',
        );
        expect(verseTextFor('Génesis 1:1')).toBe('En el principio crió Dios los cielos y la tierra.');
    });

    it('sin corchetes de palabras añadidas ni capitulares en mayúsculas', () => {
        const textos = todos().flat();
        expect(textos.filter((t) => /[[\]]/.test(t))).toEqual([]);
        expect(verseTextFor('Génesis 1:9')).toMatch(/las aguas que están debajo/);
        // La capitular «Y SARAI» es un nombre: queda con mayúscula; «Y FUERON» no.
        expect(verseTextFor('Génesis 16:1')).toMatch(/^Y Sarai, mujer de Abram/);
        expect(verseTextFor('Génesis 2:1')).toMatch(/^Y fueron acabados/);
        expect(verseTextFor('1 Reyes 19:1')).toMatch(/^Y Achab dió/);
        expect(verseTextFor('Salmos 23:1')).toBe('Salmo de David. Jehová es mi pastor; nada me faltará.');
        // Después del título del salmo, aunque abra con «¡» o «¿».
        expect(verseTextFor('Salmos 3:1')).toMatch(/Absalom su hijo\. ¡Oh Jehová/);
        expect(verseTextFor('Salmos 133:1')).toMatch(/de David\. ¡Mirad cuán bueno/);
        expect(verseTextFor('Lucas 1:5')).toMatch(/^Hubo en los días de Herodes/);
        // Las mayúsculas del original fuera de la capitular se respetan.
        expect(verseTextFor('Jeremías 23:6')).toMatch(/JEHOVÁ, JUSTICIA NUESTRA/);
    });

    it('numera como la RVR1960, que es como citan los sermones', () => {
        // La fuente numera como el hebreo en algunos pasajes: su «Jonás 2:1»
        // era el pez. El generador lo reparte en la numeración de la 1960.
        expect(verseTextFor('Jonás 1:17')).toMatch(/^Mas Jehová había prevenido un gran pez/);
        expect(verseTextFor('Jonás 2:1')).toMatch(/^Y oró Jonás/);
        expect(verseTextFor('Jonás 2:10')).toBe('Y mandó Jehová al pez, y vomitó á Jonás en tierra.');
        expect(verseTextFor('1 Samuel 24:1')).toMatch(/^Y como Saúl volvió de los Filisteos/);
        expect(verseTextFor('Job 40:1')).toMatch(/respondió Jehová á Job, y dijo:$/);
        expect(verseTextFor('Job 40:3')).toMatch(/^Y respondió Job á Jehová/);
        expect(verseTextFor('Job 41:1')).toMatch(/^¿Sacarás tú al leviathán/);
        expect(verseTextFor('2 Corintios 13:14')).toMatch(/^La gracia del Señor Jesucristo/);
        expect(verseTextFor('3 Juan 1:15')).toMatch(/^Paz sea contigo/);
    });

    it('sin las suscripciones del impreso al final de las epístolas', () => {
        expect(verseTextFor('Efesios 6:24')).toBe('Gracia sea con todos los que aman á nuestro Señor Jesucristo en sinceridad. Amén.');
        expect(verseTextFor('Romanos 16:27')).toMatch(/Amén\.$/);
        expect(verseTextFor('Hebreos 13:25')).toBe('La gracia sea con todos vosotros. Amén.');
    });

    it('lo guardado con la RVR1960 abre en la 1909, con los mismos libros', () => {
        expect(catalogVersionId('rvr1960')).toBe('RV1909');
        expect(catalogVersionId('asv')).toBe('ASV');
        expect(BibleVersionFactory.getByVersion('rvr1960').getVersionId()).toBe('RV1909');
        expect(BibleVersionFactory.getByVersion('rvr1960')).toBe(BibleVersionFactory.getByVersion('rv1909'));
        // Una marca vieja en Firestore: Jonás sigue siendo Jonás.
        expect(passageFromMark({ versionId: 'rvr1960', bookId: 'jn', chapter: 1, verse: 3 }).book).toBe('JON');
        expect(passageFromMark({ versionId: 'rv1909', bookId: 'jn', chapter: 1, verse: 3 }).book).toBe('JON');
        expect(BibleVersionFactory.getAllVersions().map((v) => v.id)).toEqual(['RV1909', 'ASV']);
    });
});

describe('filtros de búsqueda con el id de versión que pasa el lector', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { bookIdsForScope } = require('@/domain/bible/utils/BibleScopes');

    it('el Antiguo Testamento trae Salmos, Jonás e Isaías también con el id en minúsculas', () => {
        for (const versionId of ['rv1909', 'RV1909', 'rvr1960']) {
            const books = BibleVersionFactory.getByVersion(versionId).getBooks();
            const at: string[] = bookIdsForScope({ kind: 'testament', value: 'Old' }, books, versionId);
            expect(at).toHaveLength(39);
            expect(at).toEqual(expect.arrayContaining(['ps', 'jn', 'is', 'gn']));
            expect(at).not.toContain('jo');
        }
        const asv = BibleVersionFactory.getByVersion('asv').getBooks();
        expect(bookIdsForScope({ kind: 'testament', value: 'New' }, asv, 'asv')).toHaveLength(27);
    });
});

describe('marcas hechas sobre la RVR1960', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { wordRangeFor } = require('@/domain/bible/entities/BibleMark');

    it('las parciales cubren ahora el versículo entero; las de la 1909 conservan sus palabras', () => {
        expect(wordRangeFor('rvr1960', 3, 6)).toEqual({});
        expect(wordRangeFor('RVR1960', 3, 6)).toEqual({});
        expect(wordRangeFor('rv1909', 3, 6)).toEqual({ from: 3, to: 6 });
        expect(wordRangeFor('asv', 0, 2)).toEqual({ from: 0, to: 2 });
    });
});
