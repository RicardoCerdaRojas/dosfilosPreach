import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    greekLexiconShard as greekDominio,
    hebrewLexiconShard as hebrewDominio,
    lexiconPartText as textoDominio,
    oshbStrongKeys as strongDominio,
} from '@dosfilos/domain';
import { CANON_BIBLICO } from '../../library/pasajes/canonBiblico';
import {
    carpetaDelLibro,
    formaBase,
    greekLexiconShard,
    hebrewLexiconShard,
    lexiconPartText,
    oshbStrongKeys,
    textoDeEntrada,
    piezasDe,
    ubicarPalabra,
    type LexiconArticle,
    type PalabraDelCapitulo,
} from '../lexico/lexicoDelTexto';

const DATOS = resolve(__dirname, '../../../../web/public/language-data/v1');

describe('lexicoDelTexto — paridad con el dominio', () => {
    it('las copias dan lo mismo que @dosfilos/domain', () => {
        for (const l of ['ἀγάπη', 'Ἰησοῦς', 'ῥύομαι', 'κύριος', 'Κύριος', 'Ἀβραάμ', 'ΘΕΟΣ', 'ἐμβριμάομαι', 'ἀγάπη'.normalize('NFD')]) {
            expect(greekLexiconShard(l), l).toBe(greekDominio(l));
        }
        for (const s of ['1254a', '6440', '12', 'l', 'particulas']) expect(hebrewLexiconShard(s), s).toBe(hebrewDominio(s));
        for (const l of ['c/3372', '5971 a', 'm/l/6440', 'b/7225', 'l', 'c/l', 'm/1035+', ['d/8064', 'c/3615']]) {
            expect(oshbStrongKeys(l), String(l)).toEqual(strongDominio(l));
        }
        const parte = { n: '1.', nivel: 1, t: ['a ', ['d', 'b'], ' ', ['ref', 'Jo 1:1', 'John.1.1']] as const };
        expect(lexiconPartText(parte)).toBe(textoDominio(parte as never));
    });

    it('cada libro del canon tiene su carpeta de datos en su testamento, y no en el otro', () => {
        const [at, nt] = [CANON_BIBLICO.slice(0, 39), CANON_BIBLICO.slice(39)];
        for (const [id] of at) {
            expect(existsSync(resolve(DATOS, 'he', carpetaDelLibro(id, 'he')!)), id).toBe(true);
            expect(carpetaDelLibro(id, 'gr'), id).toBeNull();
        }
        for (const [id] of nt) {
            expect(existsSync(resolve(DATOS, 'gr', carpetaDelLibro(id, 'gr')!)), id).toBe(true);
            expect(carpetaDelLibro(id, 'he'), id).toBeNull();
        }
    });
});

describe('formaBase', () => {
    it('quita acentos, vocales, cantilación y puntuación; iguala sigma y finales hebreas', () => {
        expect(formaBase('ψευδοδιδάσκαλοι,')).toBe(formaBase('ψευδοδιδασκαλοι'));
        expect(formaBase('Κυρίου')).toBe('κυριου');
        expect(formaBase('λόγος')).toBe('λογοσ');
        expect(formaBase('וַיִּֽירְא֧וּ')).toBe('וייראו');
        expect(formaBase('עַמֵּךְ')).toBe('עמכ');
        expect(formaBase('כָּל־')).toBe('כל');
    });
});

const p = (r: string, t: string, l: string): PalabraDelCapitulo => ({ r, t, l });

describe('ubicarPalabra', () => {
    const palabras = [p('9!1', 'ἀγάπη,', 'ἀγάπη'), p('10!1', 'λυθήσεται,', 'λύω'), p('10!2', 'Ἰησοῦν', 'Ἰησοῦς'), p('10!3', 'Χριστὸν', 'Χριστός'), p('12!1', 'ἀγάπη', 'ἀγάπη')];
    const lemaDe = async (x: PalabraDelCapitulo) => x.l;

    it('por la forma en el versículo; si son dos palabras, las dos', async () => {
        expect(await ubicarPalabra({ palabras, versiculos: [10], palabra: 'Ἰησοῦν Χριστὸν', lemaDelAsistente: 'x', lemaDe }))
            .toEqual({ por: 'forma', palabras: [palabras[2], palabras[3]] });
    });

    it('si la forma no está, por el lema dentro del versículo', async () => {
        expect(await ubicarPalabra({ palabras, versiculos: [10], palabra: 'λυθήσονται', lemaDelAsistente: 'λύω', lemaDe }))
            .toEqual({ por: 'lema', palabras: [palabras[1]] });
    });

    it('si tampoco, por la forma en todo el capítulo (versículo mal citado)', async () => {
        expect(await ubicarPalabra({ palabras, versiculos: [11], palabra: 'ἀγάπη', lemaDelAsistente: 'nada', lemaDe }))
            .toEqual({ por: 'capitulo', palabras: [palabras[0]] });
    });

    it('formas que solo la base iguala, con lemas distintos: gana la del lema del asistente', async () => {
        // El asistente escribió «εν» sin acento: la base iguala ἐν y ἓν.
        const dos = [p('13!1', 'ἐν', 'ἐν'), p('13!2', 'ἓν', 'εἷς')];
        expect((await ubicarPalabra({ palabras: dos, versiculos: [13], palabra: 'εν', lemaDelAsistente: 'εἷς', lemaDe }))?.palabras).toEqual([dos[1]]);
        expect((await ubicarPalabra({ palabras: dos, versiculos: [13], palabra: 'εν', lemaDelAsistente: 'ἐν', lemaDe }))?.palabras).toEqual([dos[0]]);
    });

    it('el maqaf separa piezas: «כָּל־הָעָם» son dos palabras', () => {
        expect(piezasDe('כָּל־הָעָם')).toHaveLength(2);
    });

    it('sin coincidencia, null: no se adivina por el lema del asistente fuera del versículo', async () => {
        expect(await ubicarPalabra({ palabras, versiculos: [9], palabra: 'χαρά', lemaDelAsistente: 'λύω', lemaDe })).toBeNull();
    });
});

describe('textoDeEntrada', () => {
    const e: LexiconArticle = {
        id: 'x', lema: 'x', estado: 'completa',
        partes: [
            { nivel: 0, t: ['κύριος, ', ['d', 'lord']] },
            { n: '1.', nivel: 1, t: ['in general'] },
            { n: '(a)', nivel: 2, t: ['y'.repeat(50)] },
        ],
    };

    it('un renglón por parte, con número y sangría', () => {
        expect(textoDeEntrada(e)).toBe(`κύριος, lord\n1. in general\n  (a) ${'y'.repeat(50)}`);
    });

    it('corta en el límite de una parte y avisa; la primera parte siempre entra', () => {
        expect(textoDeEntrada(e, 30)).toBe('κύριος, lord\n1. in general\n[…entrada recortada]');
        expect(textoDeEntrada(e, 1)).toBe('κύριος, lord\n[…entrada recortada]');
    });
});
