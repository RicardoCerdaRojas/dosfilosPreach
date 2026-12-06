import { describe, it, expect } from 'vitest';
import { aggregateLexiconAttributions } from '../aggregateLexiconAttributions';
import type { WordStudy } from '../../entities/PastoralSeed';

const study = (overrides: Partial<WordStudy> = {}): WordStudy => ({
    word: 'δικαιοσύνη',
    reference: 'Romanos 8:4',
    pastorDiscovery: 'Pablo enmarca todo el capítulo bajo la justicia que el Espíritu produce.',
    language: 'greek',
    ...overrides,
});

describe('aggregateLexiconAttributions', () => {
    it('returns no blocks for an empty studies array', () => {
        expect(aggregateLexiconAttributions([])).toEqual([]);
    });

    it('returns no blocks when studies were authored manually (no wordAnalysisId)', () => {
        expect(aggregateLexiconAttributions([study()])).toEqual([]);
    });

    it('emits the curated attribution block when a study read the curated lexicon', () => {
        const blocks = aggregateLexiconAttributions([study({ wordAnalysisId: 'greek__dik__abc__1.0.0+lex1', lexiconSources: ['curated'] })]);
        expect(blocks).toHaveLength(1);
        expect(blocks[0].sourceId).toBe('lexicon-curated-v1');
        expect(blocks[0].title).toContain('Preach Curated Pastoral Lexicon');
        expect(blocks[0].lines.length).toBeGreaterThan(0);
    });

    it('5d (D20): un estudio con análisis pero sin `lexiconSources` (anterior a 5d) no acredita ningún léxico', () => {
        expect(aggregateLexiconAttributions([study({ wordAnalysisId: 'greek__dik__abc__1.0.0' })])).toEqual([]);
    });

    it('5d: acredita Abbott-Smith y el BDB que de verdad se leyeron, con su licencia', () => {
        const blocks = aggregateLexiconAttributions([
            study({ lexiconSources: ['curated', 'abbott-smith'] }),
            study({ language: 'hebrew', lexiconSources: ['bdb'] }),
        ]);
        expect(blocks.map((b) => b.sourceId)).toEqual(['lexicon-curated-v1', 'lexicon-abbott-smith', 'lexicon-bdb']);
        expect(blocks[1]!.lines.join(' ')).toMatch(/1922, public domain/);
    });

    it('deduplicates blocks per sourceId', () => {
        const blocks = aggregateLexiconAttributions([
            study({ wordAnalysisId: 'greek__a__abc__1.0.0+lex1', lexiconSources: ['abbott-smith'] }),
            study({ wordAnalysisId: 'greek__b__abc__1.0.0+lex1', lexiconSources: ['abbott-smith'] }),
        ]);
        expect(blocks).toHaveLength(1);
        expect(blocks[0].sourceId).toBe('lexicon-abbott-smith');
    });

    it('honours explicit usage hints for LSJ + BDB sources', () => {
        const blocks = aggregateLexiconAttributions(
            [study()],
            [
                { lemma: 'λόγος', language: 'greek', source: 'lsj' },
                { lemma: 'חֶסֶד', language: 'hebrew', source: 'bdb' },
            ],
        );
        const sourceIds = blocks.map((b) => b.sourceId);
        expect(sourceIds).toContain('lexicon-lsj');
        expect(sourceIds).toContain('lexicon-bdb');
    });

    it('la licencia real de cada edición digital: LSJ no es dominio público', () => {
        const blocks = aggregateLexiconAttributions(
            [study()],
            [
                { lemma: 'λόγος', language: 'greek', source: 'lsj' },
                { lemma: 'חֶסֶד', language: 'hebrew', source: 'bdb' },
            ],
        );
        const texto = (id: string) => blocks.find((b) => b.sourceId === id)!.lines.join(' ');
        expect(texto('lexicon-lsj')).toMatch(/CC BY-SA 4\.0/);
        expect(texto('lexicon-lsj')).not.toMatch(/public domain/i);
        expect(texto('lexicon-bdb')).toMatch(/Open Scriptures, CC BY 4\.0/);
    });
});
