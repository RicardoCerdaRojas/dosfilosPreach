import { describe, it, expect } from 'vitest';
import { buildAnnotationAnchor, extractSectionsWithBody } from '../../index';
import { insertScreenMarks, locateRenderedSelection, markIsSafe, plainViewOfMarkdown, sermonContentWithMarks } from '../sermonMarksOnScreen';

const cuerpo = 'Dios **no se cansa** de buscarte.\n\n> **Jonás 1:3** Y Jonás se levantó para huir.\n\nVer [Juan 3:16](#bible-x) y <sup>1</sup> nota.';

describe('lo que se ve vs. el cuerpo crudo (fase 5.4)', () => {
    it('el texto visible quita la marca de formato y conserva el índice crudo', () => {
        const { text, map } = plainViewOfMarkdown(cuerpo);
        expect(text).toBe('Dios no se cansa de buscarte. Jonás 1:3 Y Jonás se levantó para huir. Ver Juan 3:16 y 1 nota.');
        expect(cuerpo[map[text.indexOf('no se')]!]).toBe('n');
    });

    it('ubica una selección que cruza la negrita', () => {
        const r = locateRenderedSelection(cuerpo, 'no se cansa de buscarte')!;
        expect(cuerpo.slice(r.start, r.end)).toBe('no se cansa** de buscarte');
    });

    it('con dos apariciones, manda el contexto', () => {
        const b = 'Jonás huye. Dios llama. Jonás huye otra vez.';
        const r = locateRenderedSelection(b, 'Jonás huye', { before: 'llama. ', after: ' otra' })!;
        expect(r.start).toBe(b.lastIndexOf('Jonás huye'));
    });

    it('lo que no está, null', () => {
        expect(locateRenderedSelection(cuerpo, 'Nínive')).toBeNull();
        expect(locateRenderedSelection(cuerpo, '   ')).toBeNull();
    });
});

describe('dibujar las marcas sin romper el texto', () => {
    it('envuelve en <mark> con sus datos, de atrás hacia adelante', () => {
        const out = insertScreenMarks('Dios no se cansa de buscarte.', [
            { id: 'a', start: 0, end: 4, color: 'yellow', style: 'highlight' },
            { id: 'b', start: 20, end: 28, color: 'blue', style: 'underline' },
        ]);
        expect(out).toBe('<mark data-annotation-id="a" data-color="yellow" data-style="highlight">Dios</mark> no se cansa de <mark data-annotation-id="b" data-color="blue" data-style="underline">buscarte</mark>.');
    });

    it('no dibuja lo que cortaría la negrita, cruza párrafos o pisa otra marca', () => {
        expect(markIsSafe(cuerpo, cuerpo.indexOf('no se'), cuerpo.indexOf('de buscarte'))).toBe(false);
        expect(markIsSafe(cuerpo, 0, cuerpo.indexOf('Jonás 1:3'))).toBe(false);
        const out = insertScreenMarks('abcdef', [
            { id: 'a', start: 0, end: 4, color: 'yellow', style: 'highlight' },
            { id: 'b', start: 2, end: 6, color: 'blue', style: 'highlight' },
        ]);
        expect(out.match(/<mark/g)).toHaveLength(1);
    });

    it('REGRESIÓN D4: una marca de la tablet (ancla del cuerpo crudo) se dibuja en la web', () => {
        const contenido = '## Introducción\n\nDios no se cansa de buscarte.\n\n## I. El Dios que llama\n\nJonás huye a Tarsis.';
        const sec = extractSectionsWithBody(contenido)[1]!;
        const anc = buildAnnotationAnchor(sec.slug, sec.body, 0, 10);
        const out = sermonContentWithMarks(contenido, [{ ...anc, id: 'm1', color: 'green' }]);
        expect(out).toContain('<mark data-annotation-id="m1" data-color="green" data-style="highlight">Jonás huye</mark> a Tarsis.');
        expect(out).toContain('## Introducción');
    });

    it('sin marcas devuelve el texto tal cual; una marca cuyo texto ya no está, no se dibuja', () => {
        const c = '## A\n\nTexto.';
        expect(sermonContentWithMarks(c, [])).toBe(c);
        const out = sermonContentWithMarks(c, [{ sectionSlug: 'a', offset: 0, length: 5, exact: 'Otro.', prefix: '', suffix: '', id: 'x', color: 'yellow' }]);
        expect(out).not.toContain('<mark');
    });
});
