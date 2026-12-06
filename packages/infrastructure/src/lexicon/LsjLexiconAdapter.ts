import { LexiconEntry, WordStudyLanguage } from '@dosfilos/domain';

/**
 * Pastoral Fidelity Phase 1.5 — LSJ fallback adapter for Greek lemmas
 * outside the curated v1 set.
 *
 * v1 ships as a graceful stub: returns `null` for any lookup so the
 * `CompositeLexicon` falls through cleanly and the LLM proceeds with
 * passage + cross-refs but no lexicon entry.
 *
 * Fase 5c de confesiones (2026-12, D12): el LSJ NO se copia (griego
 * clásico, entradas enormes, CC BY-SA). La ficha de palabra muestra
 * Abbott-Smith (NT, dominio público) desde
 * `public/language-data/v1/lexicon/gr/` y enlaza el LSJ en Logeion. Si el
 * estudio pastoral de palabra lee ese mismo léxico desde la fase 5d, pero
 * en el servidor (`functions/src/pastoral-word-study/lexico/`, ADR-047), no
 * por este adaptador ni por `CompositeLexicon`, que no usa nadie.
 *
 * Until then telemetry `lexicon_gap_greek` logs every curated miss to
 * guide both curated v1.1 expansion AND LSJ adapter wire-up priority.
 */
export class LsjLexiconAdapter {
    lookup(_lemma: string, language: WordStudyLanguage): LexiconEntry | null {
        if (language !== 'greek') return null;
        return null;
    }

    get attribution(): string {
        // La digitalización de Perseus (y la de Logeion que parte de ella) es
        // CC BY-SA 4.0, no dominio público: pide atribución y compartir igual.
        return 'Liddell-Scott-Jones Greek-English Lexicon (digital text: Perseus Digital Library, CC BY-SA 4.0).';
    }
}
