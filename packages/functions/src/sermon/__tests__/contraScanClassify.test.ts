import { describe, it, expect } from 'vitest';
import {
    CONTRA_SCAN_EXCERPT_CHARS,
    CONTRA_SCAN_SYSTEM,
    buildClassifyPrompt,
    contraScanExcerpt,
    contraScanTension,
    dissentingFromRows,
    type ContraScanCandidate,
} from '../contraScanClassify';

const candidato = (over: Partial<ContraScanCandidate> = {}): ContraScanCandidate => ({
    chunkId: 'c0',
    resourceId: 'r0',
    resourceTitle: 'Predicación con propósito',
    resourceAuthor: 'Jay E. Adams',
    page: 66,
    text: 'Texto del fragmento.',
    score: 0.8,
    fromPersonalLibrary: true,
    ...over,
});

describe('dissentingFromRows', () => {
    it('REGRESIÓN: el extracto se muestra sin barras de tabla (fundador, 2026-11-29)', () => {
        // La forma que se vio en el modal: la extracción del libro dejó la tabla en markdown.
        const tabla = '| 13. «Yo ya he acabado mi trabajo.» |\n| :--- |\n| El predicador debe preparar. |';
        const [d] = dissentingFromRows([{ index: 0, tension: 'Adams sostiene X.' }], [candidato({ text: tabla })]);
        expect(d!.excerpt).toBe('13. «Yo ya he acabado mi trabajo.» El predicador debe preparar.');
        expect(d!.excerpt).not.toMatch(/\||:---/);
    });

    it('restos de separador cuando el fragmento empieza a mitad de fila o usa separadores cortos (revisión adversarial)', () => {
        expect(contraScanExcerpt(':--- | :--- |\n| Texto previo |')).toBe('Texto previo');
        expect(contraScanExcerpt('|:-:|:-:|\nUno -: dos')).toBe('Uno dos');
        // Un guion suelto, una raya o «---» dentro de una palabra son texto.
        expect(contraScanExcerpt('Dios - el Padre — guarda a-b--c')).toBe('Dios - el Padre — guarda a-b--c');
        const [d] = dissentingFromRows([{ index: 0, tension: 't' }], [candidato({ text: ':--- | :--- |\n| Texto previo |' })]);
        expect(d!.excerpt).toBe('Texto previo');
    });

    it('REGRESIÓN: si el modelo igual escribe «tu fragmento», se corrige', () => {
        expect(contraScanTension(' Tu fragmento propone X frente a tu idea. ')).toBe('El fragmento propone X frente a tu idea.');
        expect(contraScanTension('Según tu fragmento, X.')).toBe('Según el fragmento, X.');
        const [d] = dissentingFromRows([{ index: 0, tension: 'Tu fragmento propone X.' }], [candidato()]);
        expect(d!.tension).toBe('El fragmento propone X.');
    });

    it('el extracto se recorta al largo del modal, con «…»', () => {
        const [d] = dissentingFromRows([{ index: 0, tension: 't' }], [candidato({ text: 'palabra '.repeat(100) })]);
        expect(d!.excerpt).toHaveLength(CONTRA_SCAN_EXCERPT_CHARS + 1);
        expect(d!.excerpt.endsWith('…')).toBe(true);
    });

    it('solo trae fragmentos que se le dieron, con tensión, y una vez cada uno', () => {
        const cs = [candidato(), candidato({ chunkId: 'c1', page: undefined })];
        const out = dissentingFromRows(
            [
                { index: 1, tension: '  El fragmento afirma Y.  ' },
                { index: 1, tension: 'repetida' },
                { index: 2, tension: 'fuera de la lista' },
                { index: -1, tension: 'negativa' },
                { index: 0.5, tension: 'no entera' },
                { index: 0, tension: '   ' },
                { tension: 'sin índice' },
                null,
            ],
            cs,
        );
        expect(out.map((d) => [d.chunkId, d.tension])).toEqual([['c1', 'El fragmento afirma Y.']]);
        expect(out[0]).not.toHaveProperty('page');
    });

    it('conserva la procedencia del fragmento', () => {
        const [d] = dissentingFromRows([{ index: '0', tension: 't' }], [candidato()]);
        expect(d).toMatchObject({ chunkId: 'c0', resourceId: 'r0', resourceAuthor: 'Jay E. Adams', page: 66, score: 0.8, fromPersonalLibrary: true });
    });
});

describe('el pedido al clasificador', () => {
    it('REGRESIÓN: el fragmento es del autor; «tu» es solo la idea del pastor («Tu fragmento propone…»)', () => {
        expect(CONTRA_SCAN_SYSTEM).toMatch(/El fragmento es del AUTOR del libro, NUNCA del pastor/);
        expect(CONTRA_SCAN_SYSTEM).toMatch(/Nunca escribas «tu fragmento»/);
        expect(CONTRA_SCAN_SYSTEM).not.toMatch(/"tú", que nombre/);
    });

    it('cada fragmento va numerado con su autor y obra, y la idea central arriba', () => {
        const p = buildClassifyPrompt('Mi idea.', [candidato(), candidato({ resourceAuthor: 'Calvino', text: 'Otro.' })]);
        expect(p).toContain('"""Mi idea."""');
        expect(p).toContain('[0] (Jay E. Adams — «Predicación con propósito»)');
        expect(p).toContain('[1] (Calvino — «Predicación con propósito»)\n"""Otro."""');
    });
});
