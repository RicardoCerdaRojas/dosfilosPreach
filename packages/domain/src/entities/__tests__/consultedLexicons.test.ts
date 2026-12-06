import { describe, expect, it } from 'vitest';
import { consultedLexicons } from '../PastoralWordAnalysis';

describe('consultedLexicons (fase 5d, D20)', () => {
    const lexicon = { fuente: 'abbott-smith' as const, idioma: 'gr' as const, claves: ['λόγος'], lema: 'λόγος', estado: 'completa' as const };

    it('el curado si fue la fuente de la glosa, y el léxico de dominio público si se leyó', () => {
        expect(consultedLexicons({ lexiconSource: 'curated', lexicon })).toEqual(['curated', 'abbott-smith']);
        expect(consultedLexicons({ lexiconSource: 'abbott-smith', lexicon })).toEqual(['abbott-smith']);
        expect(consultedLexicons({ lexiconSource: 'curated' })).toEqual(['curated']);
    });

    it('un análisis viejo rotulado lsj/bdb sin `lexicon` no leyó ninguno', () => {
        expect(consultedLexicons({ lexiconSource: 'lsj' })).toEqual([]);
        expect(consultedLexicons({ lexiconSource: 'bdb' })).toEqual([]);
        expect(consultedLexicons({ lexiconSource: 'none' })).toEqual([]);
    });
});
