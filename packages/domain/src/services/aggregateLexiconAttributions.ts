import type { ConsultedLexicon, LexiconSource, WordStudyLanguage } from '../entities/PastoralWordAnalysis';
import type { WordStudy } from '../entities/PastoralSeed';
import type { AttributionBlock } from './aggregateRequiredAttributions';

/**
 * Pastoral Fidelity Phase 1.5 — aggregates the attribution blocks
 * required by the lexicon sources used in a sermon's word studies.
 * Mirrors the `aggregateRequiredAttributions` pattern (ADR-006) but
 * operates on `PastoralSeed.wordStudies.studies[]` rather than the
 * `CitationManifest`, because lexicon entries reach the artefact via the
 * seed, not via the per-resource library.
 *
 * Fase 5d de confesiones (D20): se acredita SOLO lo que se leyó. Cada
 * estudio guarda `lexiconSources` (los léxicos que leyó su análisis); un
 * estudio sin ese campo (anterior a 5d o escrito a mano) no acredita
 * ninguno. Antes se suponía «curado» por tener `wordAnalysisId`, y 31 de los
 * 38 análisis de producción no lo habían usado.
 */
export interface LexiconUsageHint {
    /** Lemma cited from this lexicon source. */
    lemma: string;
    /** Language of the study (drives which fallback we credit). */
    language: WordStudyLanguage;
    /** Source that the analysis recorded as primary. */
    source: LexiconSource | ConsultedLexicon;
}

const ATTRIBUTION_BY_SOURCE: Record<LexiconSource | ConsultedLexicon, AttributionBlock> = {
    curated: {
        sourceId: 'lexicon-curated-v1',
        title: 'Preach Curated Pastoral Lexicon v1.0',
        lines: [
            'Pastoral glosses + theological notes: Preach Curated Pastoral Lexicon v1.0',
            '(internally created for the Pastoral Fidelity initiative).',
            'Glosses are pastoral, not academic; they intentionally distill weight',
            'rather than reproduce a critical lexicon.',
        ],
    },
    lsj: {
        sourceId: 'lexicon-lsj',
        title: 'Liddell-Scott-Jones Greek-English Lexicon',
        lines: [
            'Greek lexical glosses: Liddell-Scott-Jones Greek-English Lexicon',
            '(digital text: Perseus Digital Library, CC BY-SA 4.0).',
        ],
    },
    'abbott-smith': {
        sourceId: 'lexicon-abbott-smith',
        title: 'Abbott-Smith, A Manual Greek Lexicon of the New Testament',
        lines: [
            'Greek lexical entries: G. Abbott-Smith, A Manual Greek Lexicon of the New Testament',
            '(1922, public domain; TEI markup: translatable-exegetical-tools).',
        ],
    },
    bdb: {
        sourceId: 'lexicon-bdb',
        title: 'Brown-Driver-Briggs Hebrew-English Lexicon',
        lines: [
            'Hebrew lexical glosses: Brown-Driver-Briggs Hebrew-English Lexicon',
            '(1906 text in the public domain; digital edition: Open Scriptures, CC BY 4.0).',
        ],
    },
};

/**
 * Returns attribution blocks for every distinct lexicon source consumed
 * by the supplied word studies. Studies without a recorded source are
 * ignored (the pastor may have added them manually before the modal).
 * The optional `usageHints` parameter lets a caller supplement the
 * inferred sources when the study itself doesn't carry the source field
 * yet (e.g. older studies pre-`wordAnalysisId`).
 */
export function aggregateLexiconAttributions(
    studies: WordStudy[],
    usageHints: LexiconUsageHint[] = [],
): AttributionBlock[] {
    const sources = new Set<LexiconSource | ConsultedLexicon>();

    for (const hint of usageHints) {
        sources.add(hint.source);
    }
    for (const s of studies) {
        for (const fuente of s.lexiconSources ?? []) sources.add(fuente);
    }

    const blocks: AttributionBlock[] = [];
    const seen = new Set<string>();
    for (const source of sources) {
        const block = ATTRIBUTION_BY_SOURCE[source];
        if (!block || seen.has(block.sourceId)) continue;
        blocks.push(block);
        seen.add(block.sourceId);
    }
    return blocks;
}
