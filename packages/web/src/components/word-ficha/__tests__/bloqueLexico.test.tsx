import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { LexiconArticle } from '@dosfilos/domain';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
const greek = vi.fn();
const hebrew = vi.fn();
vi.mock('@dosfilos/infrastructure', () => ({
    HostedLexiconProvider: class {
        greek = greek;
        hebrew = hebrew;
    },
}));
const { BloqueLexico } = await import('../lexicon/BloqueLexico');
const { enlaceLogeion, partesDelResumen } = await import('../lexicon/lexiconVista');

const largo = 'x'.repeat(400);
const agape: LexiconArticle = {
    id: 'ἀγάπη', lema: 'ἀγάπη', estado: 'completa',
    partes: [
        { nivel: 0, t: ['† ', ['grc', 'ἀγάπη'], ' [in LXX for ', ['he', 'אַהֲבָה'], ']'] },
        { nivel: 1, t: [['d', 'love'], `. ${largo}`] },
        { n: '1.', nivel: 2, t: ['to one another, ', ['ref', 'Jo 13:35', 'John.13.35']] },
    ],
};
const hesed: LexiconArticle = { id: 'h.ed.ab', lema: 'חֶסֶד', estado: 'esquema', partes: [{ nivel: 0, t: [['d', 'goodness']] }] };

beforeEach(() => {
    greek.mockReset();
    hebrew.mockReset();
});

describe('BloqueLexico (fase 5c)', () => {
    it('griego: muestra el encabezado y el primer sentido; «Ver la entrada completa» abre el resto', async () => {
        greek.mockResolvedValue(agape);
        render(<BloqueLexico idioma="gr" claves={['ἀγάπη']} lema="ἀγάπη" />);
        expect(screen.getByText('wordFicha.lexicon.loading')).toBeTruthy();
        expect(await screen.findByText('love')).toBeTruthy();
        expect(screen.queryByText('Jo 13:35')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'wordFicha.lexicon.full' }));
        expect(screen.getByText('Jo 13:35')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'wordFicha.lexicon.less' }).getAttribute('aria-expanded')).toBe('true');
        expect(screen.getByRole('link', { name: /wordFicha.lexicon.logeion/ }).getAttribute('href')).toBe(enlaceLogeion('ἀγάπη'));
        // El texto del léxico va marcado en inglés; el hebreo, de derecha a izquierda.
        expect(screen.getByText('love').closest('[lang="en"]')).toBeTruthy();
        expect(screen.getByText('אַהֲבָה').getAttribute('dir')).toBe('rtl');
        expect(greek).toHaveBeenCalledWith('ἀγάπη');
    });

    it('griego sin entrada: lo dice y deja el enlace al LSJ', async () => {
        greek.mockResolvedValue(null);
        render(<BloqueLexico idioma="gr" claves={['μόδιος']} lema="μόδιος" />);
        expect(await screen.findByText('wordFicha.lexicon.noGreekEntry')).toBeTruthy();
        expect(screen.getByRole('link', { name: /logeion/ })).toBeTruthy();
    });

    it('hebreo: rótulo «esquema»; dos Strong que llevan a la misma entrada se muestran una vez; sin entrada no se dibuja', async () => {
        hebrew.mockResolvedValue(hesed);
        const { unmount } = render(<BloqueLexico idioma="he" claves={['2617a', '2617']} />);
        expect(await screen.findByText('wordFicha.lexicon.outline')).toBeTruthy();
        // La explicación se lee sin `title`: con teclado y en el teléfono.
        expect(screen.getByText('wordFicha.lexicon.outlineNote')).toBeTruthy();
        expect(screen.getAllByTestId('entrada-lexico')).toHaveLength(1);
        expect(screen.queryByRole('link')).toBeNull();
        unmount();
        hebrew.mockResolvedValue(null);
        const { container } = render(<BloqueLexico idioma="he" claves={['7451']} />);
        await vi.waitFor(() => expect(container.innerHTML).toBe(''));
    });

    it('al pasar a otra palabra no se ve ni un instante la entrada anterior', async () => {
        greek.mockResolvedValueOnce(agape).mockReturnValueOnce(new Promise(() => {}));
        const { rerender } = render(<BloqueLexico idioma="gr" claves={['ἀγάπη']} lema="ἀγάπη" />);
        expect(await screen.findByText('love')).toBeTruthy();
        rerender(<BloqueLexico idioma="gr" claves={['χαρά']} lema="χαρά" />);
        expect(screen.queryByText('love')).toBeNull();
        expect(screen.getByText('wordFicha.lexicon.loading')).toBeTruthy();
    });

    it('un fallo al bajar el léxico se dice, sin romper la ficha', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        greek.mockRejectedValue(new Error('red'));
        render(<BloqueLexico idioma="gr" claves={['ἀγάπη']} lema="ἀγάπη" />);
        expect(await screen.findByText('wordFicha.lexicon.error')).toBeTruthy();
    });

    it('el enlace al LSJ lleva el lema en NFC aunque llegue descompuesto', () => {
        const nfc = 'https://logeion.uchicago.edu/' + encodeURIComponent('ἀγάπη'.normalize('NFC'));
        expect(enlaceLogeion('ἀγάπη'.normalize('NFD'))).toBe(nfc);
    });

    it('el resumen corta al pasar ~360 caracteres, con al menos una parte', () => {
        expect(partesDelResumen(agape.partes)).toBe(2);
        expect(partesDelResumen([{ nivel: 0, t: [largo] }, { nivel: 1, t: ['b'] }])).toBe(1);
        expect(partesDelResumen(hesed.partes)).toBe(1);
    });
});
