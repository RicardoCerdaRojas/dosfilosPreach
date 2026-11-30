import { describe, it, expect } from 'vitest';
import { classifySermonQuote, sermonQuotesForScreen } from '../sermonQuotes';
import { sermonPrintBlocks } from '../sermonPrintLayout';

describe('qué es cada cita: una regla para impreso y pantalla (fase 4.1)', () => {
    it('pasaje: la negrita del comienzo es SOLO una referencia', () => {
        expect(classifySermonQuote({ leadingBold: 'Juan 14:13', paragraphs: ['Juan 14:13 — Y todo lo que'] })).toBe('passage');
        expect(classifySermonQuote({ leadingBold: '1 Pedro 2:18-25', paragraphs: ['…'] })).toBe('passage');
        expect(classifySermonQuote({ leadingBold: 'Importante', paragraphs: ['Importante: orar'] })).toBe('highlight');
        expect(classifySermonQuote({ leadingBold: null, paragraphs: ['Juan 14:13 — Y todo'] })).toBe('highlight');
    });

    it('extracto: abre con comillas y cierra con la atribución', () => {
        expect(classifySermonQuote({ leadingBold: null, paragraphs: ['«La gracia no es…»', '— Calvino, Institución [S1]'] })).toBe('excerpt');
        // Un solo párrafo o un diálogo con raya no es extracto.
        expect(classifySermonQuote({ leadingBold: null, paragraphs: ['«La gracia no es…» — Calvino'] })).toBe('highlight');
        expect(classifySermonQuote({ leadingBold: null, paragraphs: ['—¿Quién eres?', '—Soy Jonás'] })).toBe('highlight');
        // Comillas pero sin atribución con raya: frase, no extracto.
        expect(classifySermonQuote({ leadingBold: null, paragraphs: ['«Dios es fiel»', 'y lo será siempre'] })).toBe('highlight');
    });

    it('el impreso sigue clasificando igual con la regla compartida', () => {
        const kinds = sermonPrintBlocks([
            '> **Juan 14:13** — Y todo lo que pidiereis',
            '',
            'Prosa.',
            '',
            '> «La gracia no es un premio.»',
            '>',
            '> — Calvino, Institución [S1]',
            '',
            'Más prosa.',
            '',
            '> Dios no se cansa de buscarte.',
        ].join('\n')).map((b) => b.kind).filter((k) => k !== 'paragraph');
        expect(kinds).toEqual(['passage', 'excerpt', 'highlight']);
    });
});

describe('el markdown para la pantalla', () => {
    it('quita la raya entre la referencia del pasaje y su texto', () => {
        expect(sermonQuotesForScreen('> **Juan 14:13** — Y todo lo que')).toBe('> **Juan 14:13** Y todo lo que');
        expect(sermonQuotesForScreen('> **Jonás 1:1-3** – Vino palabra')).toBe('> **Jonás 1:1-3** Vino palabra');
    });

    it('quita el id del sistema de citas de la atribución, no la página', () => {
        expect(sermonQuotesForScreen('> — Calvino, Institución [S1]')).toBe('> — Calvino, Institución');
        expect(sermonQuotesForScreen('> — Calvino, Institución [p. 45]')).toBe('> — Calvino, Institución [p. 45]');
        // REGRESIÓN (revisión): lo guardado trae `[1]` (normalizado); es el enlace a la fuente y queda.
        expect(sermonQuotesForScreen('> — Calvino, Institución [1]')).toBe('> — Calvino, Institución [1]');
        expect(sermonQuotesForScreen('> —Yo soy el camino [2]')).toBe('> —Yo soy el camino [2]');
    });

    it('no toca la prosa ni una negrita que no es referencia', () => {
        const texto = 'Dios — dice Juan — es amor.\n\n> **Importante** — orar siempre\n\nVer [1] y [S1] en la prosa.';
        expect(sermonQuotesForScreen(texto)).toBe(texto);
    });
});
