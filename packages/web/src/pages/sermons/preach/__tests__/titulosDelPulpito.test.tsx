import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@dosfilos/application', () => ({}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { PreachManuscript } from '../PreachManuscript';

const PEGADO = '# Introducción\n\n## Ilustración\n\nTexto.\n\n# I. Recordar (vv. 6-10)\n\n## Lectura: Esdras 4:6-7\n\nY en el reinado de Asuero.';
const TITULO = 'El Dios que tiene la última palabra';
const dibujar = (content: string, onOpenReference = vi.fn(), fontSize = 24) =>
    render(<PreachManuscript title={TITULO} bibleReferences={[]} content={content} marks={[]} fontSize={fontSize} onRemoveMark={vi.fn()} onOpenReference={onOpenReference} />);

describe('púlpito web: títulos del markdown pegado (D1, D4, D5)', () => {
    it('los `#` pegados son movimientos (h2 con sección), no un h1 gigante; los `##` son subtítulos', () => {
        const { container } = dibujar(PEGADO);
        const cuerpo = container.querySelector('[data-testid="preach-manuscript-body"]')!;
        expect(cuerpo.querySelector('h1')).toBeNull();
        expect([...cuerpo.querySelectorAll('h2[data-section-slug]')].map((h) => h.textContent)).toEqual(['Introducción', 'I. Recordar (vv. 6-10)']);
        expect([...cuerpo.querySelectorAll('h3')].map((h) => h.textContent)).toEqual(['Ilustración', 'Lectura: Esdras 4:6-7']);
    });

    it('REGRESIÓN: una cita en el título de un movimiento es un enlace que abre el versículo, no «[Esdras 4:6-7](#bible-…)»', () => {
        const abrir = vi.fn();
        const { container } = dibujar('## Lectura: Esdras 4:6-7\n\nTexto.', abrir);
        const h2 = container.querySelector('h2[data-section-slug]')!;
        expect(h2.textContent).toBe('Lectura: Esdras 4:6-7');
        expect(container.textContent).not.toContain('](#bible-');
        fireEvent.click(screen.getByText('Esdras 4:6-7'));
        expect(abrir).toHaveBeenCalledWith('Esdras 4:6-7');
    });

    it('los títulos crecen con la letra y tienen tope bajo el título del sermón (48px)', () => {
        const { container } = dibujar('## Movimiento\n\n### Sub\n\nTexto.\n\n#### Hondo', vi.fn(), 40);
        const cuerpo = container.querySelector('[data-testid="preach-manuscript-body"]') as HTMLElement;
        expect(cuerpo.style.fontSize).toBe('40px');
        expect(cuerpo.querySelector('h2')!.className).toContain('text-[length:min(1.25em,44px)]');
        expect(cuerpo.querySelector('h3')!.className).toContain('text-[length:min(1.1em,40px)]');
        expect(cuerpo.querySelector('h4')!.className).toContain('text-[length:1em]');
    });
});
