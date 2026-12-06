import { LexiconEntry, WordStudyLanguage } from '@dosfilos/domain';

/**
 * Pastoral Fidelity Phase 1.5 — BDB fallback adapter for Hebrew lemmas
 * outside the curated v1 set.
 *
 * Ships as a graceful stub — see the LSJ adapter docblock.
 *
 * Fase 5c de confesiones (2026-12, D13): el BDB de Open Scriptures ya está
 * en `public/language-data/v1/lexicon/he/` (por Strong de OSHB con su letra)
 * y lo muestra la ficha de palabra. Desde la fase 5d el estudio pastoral de
 * palabra lo lee en el servidor (`functions/src/pastoral-word-study/lexico/`,
 * ADR-047), no por este adaptador.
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
