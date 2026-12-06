import { describe, expect, it } from 'vitest';
import { indiceNormalizado, lemaNormalizado, lookupCuratedEntry } from '../curatedLexicon';

describe('lookupCuratedEntry (5d): el lema exacto y, si no, normalizado', () => {
    it('el lema exacto, en NFC o NFD', () => {
        expect(lookupCuratedEntry('λόγος', 'greek')?.primaryGloss).toBeTruthy();
        expect(lookupCuratedEntry('λόγος'.normalize('NFD'), 'greek')).toEqual(lookupCuratedEntry('λόγος', 'greek'));
    });

    it('con mayúscula o sin acentos («Λόγος», «λογος») encuentra la misma entrada', () => {
        const λόγος = lookupCuratedEntry('λόγος', 'greek');
        expect(lookupCuratedEntry('Λόγος', 'greek')).toEqual(λόγος);
        expect(lookupCuratedEntry('λογος', 'greek')).toEqual(λόγος);
    });

    it('el hebreo sin vocales encuentra la entrada con vocales', () => {
        expect(lookupCuratedEntry('חסד', 'hebrew')).toEqual(lookupCuratedEntry('חֶסֶד', 'hebrew'));
    });

    it('no cruza idiomas ni inventa', () => {
        expect(lookupCuratedEntry('λόγος', 'hebrew')).toBeNull();
        expect(lookupCuratedEntry('χαρά', 'greek')).toBeNull();
    });

    it('lemaNormalizado: sin marcas, sin puntuación, minúscula, sigma final', () => {
        expect(lemaNormalizado('Λόγος.')).toBe('λογοσ');
        expect(lemaNormalizado('שָׁלוֹם')).toBe('שלומ'.replace('מ', 'ם'));
    });

    it('dos entradas con la misma clave normalizada: la clave no sirve (null), mejor sin curado que con el de otra palabra', () => {
        const indice = indiceNormalizado([
            { language: 'hebrew', lemma: 'דָּבָר' },
            { language: 'hebrew', lemma: 'דָּבַר' },
            { language: 'greek', lemma: 'λόγος' },
        ]);
        expect(indice.get('hebrew:דבר')).toBeNull();
        expect(indice.get('greek:λογοσ')).toEqual({ language: 'greek', lemma: 'λόγος' });
    });
});
