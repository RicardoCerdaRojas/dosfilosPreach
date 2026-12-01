import { describe, it, expect } from 'vitest';
import { buildAnnotationAnchor, extractSectionsWithBody } from '../../index';
import { insertScreenMarks, locateRenderedSelection, markIsSafe, overlappingMark, plainViewOfMarkdown, sermonContentWithMarks } from '../sermonMarksOnScreen';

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
        expect(out).toBe('<mark data-annotation-id="a" data-color="yellow" data-style="highlight">abcd</mark>ef');
    });

    it('no cruza párrafos ni envuelve etiquetas', () => {
        expect(markIsSafe('Uno.\n\nDos.', 0, 9)).toBe(false);
        expect(markIsSafe('Uno <sup>1</sup> dos', 0, 18)).toBe(false);
        expect(markIsSafe('Uno.\nDos.', 0, 9)).toBe(true);
    });

    it('REGRESIÓN D4: una marca de la tablet (ancla del cuerpo crudo) se dibuja en la web', () => {
        const contenido = '## Introducción\n\nDios no se cansa de buscarte.\n\n## I. El Dios que llama\n\nJonás huye a Tarsis.';
        const sec = extractSectionsWithBody(contenido)[1]!;
        const anc = buildAnnotationAnchor(sec.slug, sec.body, 0, 10);
        const out = sermonContentWithMarks(contenido, [{ ...anc, id: 'm1', color: 'green' }]);
        expect(out).toContain('<mark data-annotation-id="m1" data-color="green" data-style="highlight">Jonás huye</mark> a Tarsis.');
        expect(out).toContain('<h2 data-section-slug="introduccion">Introducción</h2>');
        expect(out).toContain(`<h2 data-section-slug="${sec.slug}">I. El Dios que llama</h2>`);
    });

    it('sin marcas, el mismo texto con cada encabezado y su sección; una marca cuyo texto ya no está, no se dibuja', () => {
        const c = '## A\n\nTexto.';
        expect(sermonContentWithMarks(c, [])).toBe('<h2 data-section-slug="a">A</h2>\n\nTexto.');
        const out = sermonContentWithMarks(c, [{ sectionSlug: 'a', offset: 0, length: 5, exact: 'Otro.', prefix: '', suffix: '', id: 'x', color: 'yellow' }]);
        expect(out).not.toContain('<mark');
    });
});

describe('revisión adversarial de la fase 5', () => {
    it('A1: se puede marcar DENTRO de una negrita (antes no)', () => {
        const b = 'Dios **no se cansa** de buscarte.';
        const r = locateRenderedSelection(b, 'cansa')!;
        expect(markIsSafe(b, r.start, r.end)).toBe(true);
        const entero = locateRenderedSelection(b, 'no se cansa')!;
        expect(markIsSafe(b, entero.start, entero.end)).toBe(true);
        expect(insertScreenMarks(b, [{ id: 'a', ...r, color: 'yellow', style: 'highlight' }])).toBe('Dios **no se <mark data-annotation-id="a" data-color="yellow" data-style="highlight">cansa</mark>** de buscarte.');
    });

    it('A1: en una lista con `*` se marca cualquier ítem', () => {
        const b = '* Primero\n* Segundo';
        const r = locateRenderedSelection(b, 'Primero')!;
        expect(markIsSafe(b, r.start, r.end)).toBe(true);
    });

    it('A1: lo que corta una negrita o un enlace sigue sin dibujarse', () => {
        const b = 'Dios **no se cansa** de [buscarte](#x) siempre.';
        expect(markIsSafe(b, b.indexOf('cansa'), b.indexOf(' de '))).toBe(false);
        expect(markIsSafe(b, b.indexOf('buscarte'), b.indexOf('siempre'))).toBe(false);
        const r = locateRenderedSelection(b, 'de buscarte siempre')!;
        expect(markIsSafe(b, r.start, r.end)).toBe(true);
    });

    it('M3: «[1]», entidades y snake_case se ven como en pantalla', () => {
        const b = 'nota [1] aquí; más &amp; menos;&#x20;fin de un_campo.';
        expect(plainViewOfMarkdown(b).text).toBe('nota [1] aquí; más & menos; fin de un_campo.');
        expect(locateRenderedSelection(b, 'nota [1] aquí')).not.toBeNull();
        const r = locateRenderedSelection(b, 'más & menos')!;
        expect(b.slice(r.start, r.end)).toBe('más &amp; menos');
    });

    it('M7: encuentra la marca que ya está donde cae un rango nuevo', () => {
        const body = 'Dios no se cansa de buscarte.';
        const m = { ...buildAnnotationAnchor('a', body, 5, 16), id: 'x', color: 'yellow' };
        expect(overlappingMark(body, 'a', 10, 20, [m])?.id).toBe('x');
        expect(overlappingMark(body, 'a', 17, 28, [m])).toBeNull();
        expect(overlappingMark(body, 'b', 10, 20, [m])).toBeNull();
    });
});

