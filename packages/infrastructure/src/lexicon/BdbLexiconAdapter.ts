import { LexiconEntry, WordStudyLanguage } from '@dosfilos/domain';

/**
 * Pastoral Fidelity Phase 1.5 — BDB fallback adapter for Hebrew lemmas
 * outside the curated v1 set.
 *
 * Ships as a graceful stub — see the LSJ adapter docblock for the same
 * rationale and follow-up tracking.
 */
export class BdbLexiconAdapter {
    lookup(_lemma: string, language: WordStudyLanguage): LexiconEntry | null {
        if (language !== 'hebrew') return null;
        return null;
    }

    get attribution(): string {
        // El texto de 1906 es de dominio público; la edición digital de Open
        // Scriptures es CC BY 4.0 y pide atribución.
        return 'Brown-Driver-Briggs Hebrew-English Lexicon (1906 text in the public domain; digital edition: Open Scriptures, CC BY 4.0).';
    }
}
