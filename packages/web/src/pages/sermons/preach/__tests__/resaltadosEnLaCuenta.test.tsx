import { describe, it, expect, vi, beforeEach } from 'vitest';
import React, { useRef } from 'react';
import { render, renderHook, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { buildAnnotationAnchor, extractSectionsWithBody } from '@dosfilos/domain';

const m = vi.hoisted(() => ({ listMarks: vi.fn(), addMark: vi.fn(), removeMark: vi.fn() }));
vi.mock('@dosfilos/application', () => ({ sermonMarksService: m }));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'u1' } }) }));
// `t` estable, como el de i18next (una función nueva por render rompería la memoización).
const T = vi.hoisted(() => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${Object.values(o).join('|')}` : k) }));
vi.mock('react-i18next', () => ({ useTranslation: () => T }));
const toastMock = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock('sonner', () => ({ toast: toastMock }));

import { describeSelection, useSermonMarks } from '@/hooks/useSermonMarks';
import { PreachManuscript } from '../PreachManuscript';

const CONTENIDO = '## Introducción\n\nDios no se cansa de buscarte.\n\n## I. El Dios que llama\n\nJonás **huye** a Tarsis.\n\n## I. El Dios que llama\n\nOtra vez el mismo título.';
const seccion = (i: number) => extractSectionsWithBody(CONTENIDO)[i]!;

beforeEach(() => {
    m.listMarks.mockReset().mockResolvedValue([]);
    m.addMark.mockReset().mockImplementation(async (_s: string, _u: string, anchor: object, color: string, style: string) => ({ ...anchor, id: 'nueva', color, style }));
    m.removeMark.mockReset().mockResolvedValue(undefined);
    try { window.localStorage.clear(); } catch { /* */ }
});

describe('el manuscrito del púlpito (fase 5.4)', () => {
    it('REGRESIÓN D4: dibuja la marca que hizo la tablet (mismo ancla)', () => {
        const s = seccion(1);
        const anchor = buildAnnotationAnchor(s.slug, s.body, 0, 5);
        render(<PreachManuscript title="T" bibleReferences={[]} content={CONTENIDO} marks={[{ ...anchor, id: 'm1', color: 'green', style: 'highlight' }]} fontSize={24} onRemoveMark={vi.fn()} onOpenReference={vi.fn()} />);
        const mark = document.querySelector('mark[data-annotation-id="m1"]')!;
        expect(mark.textContent).toBe('Jonás');
        expect(mark.className).toContain('bg-green-200');
    });

    it('cada ## lleva el slug del dominio, también con títulos repetidos', () => {
        render(<PreachManuscript title="T" bibleReferences={[]} content={CONTENIDO} marks={[]} fontSize={24} onRemoveMark={vi.fn()} onOpenReference={vi.fn()} />);
        const slugs = [...document.querySelectorAll('h2')].map((h) => h.getAttribute('data-section-slug'));
        expect(slugs).toEqual(extractSectionsWithBody(CONTENIDO).map((s) => s.slug));
        expect(new Set(slugs).size).toBe(3);
    });

    it('quitar una marca con teclado', async () => {
        const s = seccion(0);
        const quitar = vi.fn();
        render(<PreachManuscript title="T" bibleReferences={[]} content={CONTENIDO} marks={[{ ...buildAnnotationAnchor(s.slug, s.body, 0, 4), id: 'm1', color: 'yellow', style: 'highlight' }]} fontSize={24} onRemoveMark={quitar} onOpenReference={vi.fn()} />);
        (document.querySelector('mark') as HTMLElement).focus();
        await userEvent.keyboard('{Enter}');
        expect(quitar).toHaveBeenCalledWith('m1');
    });
});

describe('lo seleccionado → sección y contexto', () => {
    it('toma la sección del último ## anterior y el contexto del párrafo', () => {
        render(<PreachManuscript title="T" bibleReferences={[]} content={CONTENIDO} marks={[]} fontSize={24} onRemoveMark={vi.fn()} onOpenReference={vi.fn()} />);
        const root = screen.getByTestId('preach-manuscript');
        const p = [...root.querySelectorAll('p')].find((x) => x.textContent?.startsWith('Jonás'))!;
        const r = document.createRange();
        r.setStart(p.firstChild!, 0);
        r.setEnd(p.firstChild!, 5);
        const d = describeSelection(r, root)!;
        expect(d.text).toBe('Jonás');
        expect(d.sectionSlug).toBe(seccion(1).slug);
        expect(d.after.startsWith(' huye')).toBe(true);
    });
});

function conCliente(children: React.ReactNode) {
    return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

describe('guardar en la cuenta (fase 5.4)', () => {
    it('REGRESIÓN D4: los resaltados viejos de este navegador se suben una vez; los que no se ubican se quedan aquí', async () => {
        window.localStorage.setItem('sermon-s1-highlights', JSON.stringify([
            { text: 'Dios no se cansa', contextBefore: '', contextAfter: ' de buscarte', color: 'pink', style: 'highlight' },
            { text: 'texto que ya no está', contextBefore: '', contextAfter: '', color: 'yellow', style: 'highlight' },
        ]));
        renderHook(() => {
            const ref = useRef<HTMLDivElement>(null);
            return useSermonMarks('s1', CONTENIDO, ref);
        }, { wrapper: ({ children }) => conCliente(children) });
        await waitFor(() => expect(m.addMark).toHaveBeenCalledTimes(1));
        const [, usuario, anchor, color] = m.addMark.mock.calls[0]!;
        expect(usuario).toBe('u1');
        expect(anchor).toMatchObject({ sectionSlug: 'introduccion', exact: 'Dios no se cansa' });
        expect(color).toBe('pink');
        await waitFor(() => expect(JSON.parse(window.localStorage.getItem('sermon-s1-highlights')!)).toHaveLength(1));
        // Avisa cuántos no se ubicaron (antes no se decía nada).
        await waitFor(() => expect(toastMock.info).toHaveBeenCalledWith('marks.notMigrated:1'));
    });

    it('sin nada viejo, no sube nada', async () => {
        renderHook(() => {
            const ref = useRef<HTMLDivElement>(null);
            return useSermonMarks('s1', CONTENIDO, ref);
        }, { wrapper: ({ children }) => conCliente(children) });
        await act(async () => {});
        expect(m.addMark).not.toHaveBeenCalled();
    });
});

describe('revisión adversarial de la fase 5', () => {
    const marca = () => {
        const s = seccion(1);
        return [{ ...buildAnnotationAnchor(s.slug, s.body, 0, 5), id: 'm1', color: 'green' as const, style: 'highlight' as const }];
    };

    it('A2: redibujar la página (el cronómetro) NO vuelve a montar el texto', () => {
        const marks = marca();
        const quitar = vi.fn();
        const abrir = vi.fn();
        const refs: string[] = [];
        function Pagina({ tic }: { tic: number }) {
            return <div data-tic={tic}><PreachManuscript title="T" bibleReferences={refs} content={CONTENIDO} marks={marks} fontSize={24} onRemoveMark={quitar} onOpenReference={abrir} /></div>;
        }
        const { rerender } = render(<Pagina tic={0} />);
        const antes = document.querySelector('mark[data-annotation-id="m1"]');
        rerender(<Pagina tic={1} />);
        rerender(<Pagina tic={2} />);
        expect(document.querySelector('mark[data-annotation-id="m1"]')).toBe(antes);
    });

    it('M2: con el texto repetido, el contexto es el de la aparición seleccionada', () => {
        const c = '## A\n\nDios es amor, y otra vez: Dios es amor eterno.';
        render(<PreachManuscript title="T" bibleReferences={[]} content={c} marks={[]} fontSize={24} onRemoveMark={vi.fn()} onOpenReference={vi.fn()} />);
        const root = screen.getByTestId('preach-manuscript-body');
        const p = root.querySelector('p')!;
        const texto = p.firstChild!.textContent!;
        const i = texto.lastIndexOf('Dios es amor');
        const r = document.createRange();
        r.setStart(p.firstChild!, i);
        r.setEnd(p.firstChild!, i + 12);
        const d = describeSelection(r, root)!;
        expect(d.before.endsWith('otra vez: ')).toBe(true);
        expect(d.after.startsWith(' eterno')).toBe(true);
    });

    it('M4: Enter sobre un versículo DENTRO de una marca abre el versículo y no quita la marca', async () => {
        const c = '## A\n\nComo dice Juan 3:16 hoy.';
        const s = extractSectionsWithBody(c)[0]!;
        const anc = buildAnnotationAnchor(s.slug, s.body, 0, s.body.indexOf(' hoy'));
        const quitar = vi.fn();
        const abrir = vi.fn();
        render(<PreachManuscript title="T" bibleReferences={[]} content={c} marks={[{ ...anc, id: 'm1', color: 'yellow', style: 'highlight' }]} fontSize={24} onRemoveMark={quitar} onOpenReference={abrir} />);
        screen.getByRole('button', { name: /manuscript\.openPassage/ }).focus();
        await userEvent.keyboard('{Enter}');
        expect(abrir).toHaveBeenCalledWith('Juan 3:16');
        expect(quitar).not.toHaveBeenCalled();
    });

    it('M4: hacer clic mientras hay texto seleccionado no quita la marca', async () => {
        const quitar = vi.fn();
        render(<PreachManuscript title="T" bibleReferences={[]} content={CONTENIDO} marks={marca()} fontSize={24} onRemoveMark={quitar} onOpenReference={vi.fn()} />);
        const mark = document.querySelector('mark')!;
        const sel = window.getSelection()!;
        const r = document.createRange();
        r.selectNodeContents(mark);
        sel.removeAllRanges();
        sel.addRange(r);
        mark.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(quitar).not.toHaveBeenCalled();
        sel.removeAllRanges();
    });

    it('la marca se anuncia con su texto', () => {
        render(<PreachManuscript title="T" bibleReferences={[]} content={CONTENIDO} marks={marca()} fontSize={24} onRemoveMark={vi.fn()} onOpenReference={vi.fn()} />);
        expect(document.querySelector('mark')!.getAttribute('aria-label')).toBe('marks.remove: Jonás');
    });
});

