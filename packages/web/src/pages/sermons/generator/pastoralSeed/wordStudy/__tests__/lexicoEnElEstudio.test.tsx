import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { KeyWordCandidate, PastoralWordAnalysis, WordStudy } from '@dosfilos/domain';

vi.mock('@/i18n', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
const { servirLexicoLocal } = await import('@/components/word-ficha/__tests__/lexicoLocal');
servirLexicoLocal();
const { WordAnalysisPanel } = await import('../WordAnalysisPanel');
const { DiscoveryEditor } = await import('../DiscoveryEditor');

const seleccionada: KeyWordCandidate = { word: 'λόγος', transliteration: 'logos', lemma: 'λόγος', verseRef: 'Juan 1:1', theologicalWeight: 9, rationale: 'r' };
const analisis = (extra: Partial<PastoralWordAnalysis> = {}): PastoralWordAnalysis => ({
    word: { original: 'λόγος', transliteration: 'logos', lemma: 'λόγος' },
    gloss: { primary: 'palabra', semanticRange: ['palabra', 'mensaje'] },
    grammaticalFunctionInVerse: 'sujeto',
    resonances: [],
    theologicalWeight: 'peso',
    lexiconSource: 'abbott-smith',
    language: 'greek',
    ...extra,
});
const panel = (a: PastoralWordAnalysis) => render(
    <WordAnalysisPanel selected={seleccionada} language="greek" analysis={a} cacheHit={false} loading={false} error={null} onRetry={() => {}} />,
);

describe('estudio pastoral de palabra — el léxico que leyó el asistente (fase 5d, D19)', () => {
    it('muestra la entrada real de Abbott-Smith debajo del análisis, con el enlace al LSJ', async () => {
        panel(analisis({ lexicon: { fuente: 'abbott-smith', idioma: 'gr', claves: ['λόγος'], lema: 'λόγος', estado: 'completa' } }));
        const bloque = await screen.findByTestId('lexico-gr');
        await waitFor(() => expect(bloque.textContent).toMatch(/\bword\b/i));
        expect(bloque.querySelector('a[href^="https://logeion.uchicago.edu/"]')).toBeTruthy();
    });

    it('el BDB con su rótulo de estado', async () => {
        panel(analisis({ language: 'hebrew', lexiconSource: 'bdb', lexicon: { fuente: 'bdb', idioma: 'he', claves: ['5971a'], lema: 'עַם', estado: 'esquema' } }));
        expect(await screen.findByText('wordFicha.lexicon.outline')).toBeTruthy();
    });

    it('un análisis sin léxico (o anterior a 5d, rotulado lsj) no muestra ninguno', () => {
        panel(analisis({ lexiconSource: 'lsj' }));
        expect(screen.queryByTestId('lexico-gr')).toBeNull();
    });

    it('al guardar el descubrimiento, el estudio anota los léxicos leídos', async () => {
        const onSave = vi.fn(async (_s: WordStudy) => {});
        render(<DiscoveryEditor selected={seleccionada} language="greek" wordAnalysisId="greek__λόγος__h__1.0.0+lex1" lexiconSources={['curated', 'abbott-smith']} onSave={onSave} onSaved={() => {}} />);
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'El Verbo existía antes de todo lo creado, y Juan lo dice primero.' } });
        fireEvent.click(screen.getByRole('button'));
        await waitFor(() => expect(onSave).toHaveBeenCalled());
        expect(onSave.mock.calls[0]![0]).toMatchObject({ wordAnalysisId: 'greek__λόγος__h__1.0.0+lex1', lexiconSources: ['curated', 'abbott-smith'] });
    });

    it('sin léxicos leídos, el estudio no lleva el campo', async () => {
        const onSave = vi.fn(async (_s: WordStudy) => {});
        render(<DiscoveryEditor selected={seleccionada} language="greek" wordAnalysisId="x" lexiconSources={[]} onSave={onSave} onSaved={() => {}} />);
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'El Verbo existía antes de todo lo creado, y Juan lo dice primero.' } });
        fireEvent.click(screen.getByRole('button'));
        await waitFor(() => expect(onSave).toHaveBeenCalled());
        expect('lexiconSources' in onSave.mock.calls[0]![0]).toBe(false);
    });
});
