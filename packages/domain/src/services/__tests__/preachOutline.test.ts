import { describe, expect, it } from 'vitest';
import { buildOutline } from '../preachOutline';

const movimiento = [
    '> **Jonás 4:5-8** — 5 Y salió Jonás de la ciudad, y acampó hacia el oriente de la ciudad, y se hizo allí una enramada.',
    '> 6 Y preparó Jehová Dios una calabacera.',
    '',
    'El desprecio por Nínive revela algo. **Ama la planta, no al Dios que la preparó.** Y eso nos confronta.',
    '',
    'Jonás sale de Nínive y se sienta a esperar. Su salida muestra que no le importa la ciudad.',
    '',
    '### Ilustración',
    '* El rey Luis XVI escribió «Rien» el 14 de julio.',
    '1. Primero, *mirar* lo que Dios prepara.',
    '2. Segundo, la gracia.',
].join('\n');

describe('bosquejo de un movimiento (C7)', () => {
    const outline = buildOutline(movimiento);

    it('la cita queda como un recordatorio de una línea, sin el markdown', () => {
        expect(outline[0]).toMatchObject({ kind: 'quote' });
        expect(outline[0]!.text.startsWith('Jonás 4:5-8 —')).toBe(true);
        expect(outline.filter((i) => i.kind === 'quote')).toHaveLength(1);
    });

    it('de un párrafo con negrita queda la negrita; sin negrita, la primera oración', () => {
        expect(outline).toContainEqual({ kind: 'emphasis', text: 'Ama la planta, no al Dios que la preparó.' });
        expect(outline).toContainEqual({ kind: 'cue', text: 'Jonás sale de Nínive y se sienta a esperar.' });
    });

    it('subtítulos y viñetas completas, con su número y sin asteriscos', () => {
        expect(outline).toContainEqual({ kind: 'heading', text: 'Ilustración' });
        expect(outline).toContainEqual({ kind: 'point', text: 'El rey Luis XVI escribió «Rien» el 14 de julio.' });
        expect(outline).toContainEqual({ kind: 'point', text: 'Primero, mirar lo que Dios prepara.', ordinal: '1' });
    });

    it('un párrafo larguísimo sin punto se recorta', () => {
        const [cue] = buildOutline('palabra '.repeat(80));
        expect(cue!.text.length).toBeLessThanOrEqual(140);
        expect(cue!.text.endsWith('…')).toBe(true);
    });
});

describe('bosquejo y saltos de línea (LINE_BREAK_RULE)', () => {
    it('REGRESIÓN: el salto estándar del editor no deja una barra suelta en el bosquejo', () => {
        const items = buildOutline('A nivel institucional\\\nHace muchos años observé algo.\n\n1. Primero.\\\n   Debemos resistir.\n\n> Uno\\\n> Dos');
        expect(items.map((i) => i.text).join(' | ')).not.toContain('\\');
    });
});


describe('bosquejo y negrita con cursiva', () => {
    it('REGRESIÓN (iPad 2026-12-07): `***…***` no deja un asterisco suelto', () => {
        const items = buildOutline('Daniel 6:4 dice que ***"buscaban ocasión para acusar a Daniel"***. Y siguió.');
        expect(items).toEqual([{ kind: 'emphasis', text: '"buscaban ocasión para acusar a Daniel"' }]);
    });

    it('marcas a medias tampoco dejan asteriscos (italic que abre una negrita, cuatro asteriscos)', () => {
        expect(buildOutline('Dice ***a** b*. Y siguió.').map((i) => i.text)).toEqual(['a']);
        expect(buildOutline('Dice ****fiel****. Y siguió.').map((i) => i.text)).toEqual(['fiel']);
    });

    it('en subtítulos y viñetas, igual', () => {
        expect(buildOutline('### ***Ilustración***\n\n- ***Primero***')).toEqual([
            { kind: 'heading', text: 'Ilustración' },
            { kind: 'point', text: 'Primero' },
        ]);
    });

    it('dos negritas en el párrafo, una de ellas con cursiva: dos renglones limpios', () => {
        const items = buildOutline('**Primero** y luego ***segundo***.');
        expect(items.map((i) => i.text)).toEqual(['Primero', 'segundo']);
    });
});
