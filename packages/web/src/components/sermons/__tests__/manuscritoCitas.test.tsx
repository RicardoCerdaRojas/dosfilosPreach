import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${Object.values(o).join('|')}` : k), i18n: { language: 'es' } }) }));

import { SermonPreview } from '../SermonPreview';

const TITULO = 'El Dios que persigue';
const pintar = (content: string, extra: Record<string, unknown> = {}) =>
    render(<SermonPreview title={TITULO} content={content} {...extra} />);

describe('manuscrito en pantalla (fase 4.1)', () => {
    it('extracto: atribución sin el id del sistema de citas; la página queda', () => {
        pintar('> «La gracia no es un premio.»\n>\n> — Calvino, Institución [S1]\n\nProsa.\n\n> «Otra.»\n>\n> — Lutero, Comentario [p. 45]');
        const citas = document.querySelectorAll('blockquote');
        expect([...citas].map((c) => c.getAttribute('data-quote-kind'))).toEqual(['excerpt', 'excerpt']);
        expect(citas[0]!.textContent).not.toContain('[S1]');
        expect(citas[1]!.textContent).toContain('[p. 45]');
    });

    it('un texto viejo con «📖» guardado en el enlace se ve sin emoji', () => {
        pintar('Lee [📖 Juan 3:16](#bible-Juan%203%3A16) hoy.');
        const ref = screen.getByTestId('sermon-bible-ref');
        expect(ref.textContent).toBe('Juan 3:16');
    });

    it('la referencia abre el pasaje con teclado', async () => {
        pintar('Lee Juan 3:16 hoy.');
        screen.getByTestId('sermon-bible-ref').focus();
        await userEvent.keyboard('{Enter}');
        expect(await screen.findByRole('dialog')).toBeTruthy();
    });

    it('sin estado ni fecha no los inventa (antes: fecha de hoy y «Borrador» por defecto)', () => {
        pintar('Texto.');
        expect(screen.queryByTestId('sermon-status-chip')).toBeNull();
        expect(screen.getByTestId('sermon-manuscript-header').textContent).toBe('El Dios que persigue');
    });
});
