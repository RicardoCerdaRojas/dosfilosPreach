import { describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { Text } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { buildOutline } from '@dosfilos/domain';

import { READING_MODES } from '@/core/theme/readingModes';
import { PreachOutline } from '../PreachOutline';

const MANUSCRITO = [
    '### Lectura: Jonás 1:1-3',
    '',
    '**1** Vino palabra de Jehová a Jonás.',
    '',
    '### Exposición',
    '',
    '***Dios no suelta al que huye.***',
    '',
    '**Jonás huye a Tarsis.** Dice el texto que ***"se levantó para huir"*** de la presencia de Jehová.',
    '',
    'Un párrafo de pura prosa que no va al bosquejo.',
    '',
    '> **Huir de Dios siempre cuesta más que obedecerle.**',
    '',
    '### Ilustración: El niño que se escondió',
    '',
    '### Implicaciones',
    '',
    '1. No hay lugar lejos de Dios.',
].join('\n');

/** El texto que se ve en un `Text`, también el de sus `Text` anidados. */
function plano(node: ReactTestInstance | string): string {
    if (typeof node === 'string') return node;
    return [node.props.children].flat().map((c) => (c && typeof c === 'object' ? plano(c as ReactTestInstance) : String(c ?? ''))).join('');
}

function render(markdown: string, onTapAt: (x: number) => void = () => undefined): ReactTestRenderer {
    let renderer!: ReactTestRenderer;
    act(() => {
        renderer = create(
            <PreachOutline items={buildOutline(markdown)} tokens={READING_MODES.claro} fontSize={28} face="lexend" onTapAt={onTapAt} />,
        );
    });
    return renderer;
}

describe('bosquejo en el atril', () => {
    const renderer = render(MANUSCRITO);
    const nodos = renderer.root.findAllByType(Text);
    const t = nodos.map((n) => plano(n));
    const estilo = (texto: string) =>
        nodos.find((n) => n.props.children === texto)!.props.style as { color: string; fontSize: number };

    it('muestra lo que no se puede olvidar, y no el resto del manuscrito', () => {
        expect(t).toEqual(
            expect.arrayContaining([
                'Lectura · Jonás 1:1-3',
                'Exposición',
                'Dios no suelta al que huye.',
                '1',
                'Jonás huye a Tarsis.',
                '"se levantó para huir"',
                'Huir de Dios siempre cuesta más que obedecerle.',
                'Ilustración · El niño que se escondió',
                'No hay lugar lejos de Dios.',
            ]),
        );
        expect(t.join(' ')).not.toContain('Vino palabra');
        expect(t.join(' ')).not.toContain('pura prosa');
        // El «1» del versículo no queda suelto: el único «1» es el número de la idea.
        expect(t.filter((x) => x === '1')).toHaveLength(1);
        expect(t).toContain('•');
    });

    it('jerarquía: la idea del punto, plena; la cita breve, chica y atenuada; los rótulos, en el acento', () => {
        const tesis = estilo('Dios no suelta al que huye.');
        const idea = estilo('Jonás huye a Tarsis.');
        const cita = estilo('"se levantó para huir"');
        expect(tesis.color).toBe(READING_MODES.claro.textPrimary);
        expect(tesis.fontSize).toBe(28);
        expect(idea.fontSize).toBeLessThan(tesis.fontSize);
        expect(cita.color).toBe(READING_MODES.claro.textSecondary);
        expect(cita.fontSize).toBeLessThan(idea.fontSize);
        expect(estilo('Exposición').color).toBe(READING_MODES.claro.accent);
    });

    it('REGRESIÓN (iPad, 2026-12-07): la cita de autoridad y las referencias se ven con su texto', () => {
        const r = render(
            [
                '### Cita de autoridad',
                '',
                '> "El que huye de Dios huye de su propia vida." — Juan Calvino, *Comentario a Jonás*.',
                '',
                '### Referencias cruzadas',
                '',
                '- No hay dónde esconderse de Dios (Salmo 139:7).',
            ].join('\n'),
        );
        const vistos = r.root.findAllByType(Text).map((n) => plano(n));
        expect(vistos).toEqual(
            expect.arrayContaining([
                'Cita de autoridad · Juan Calvino',
                'El que huye de Dios huye de su propia vida.',
                'Salmo 139:7 · No hay dónde esconderse de Dios',
            ]),
        );
        // La cita se lee tal cual: en el color del texto, no atenuada.
        const cita = r.root.findAllByType(Text).find((n) => n.props.children === 'El que huye de Dios huye de su propia vida.')!;
        expect(cita.props.style.color).toBe(READING_MODES.claro.textPrimary);
    });

    it('un toque sobre el texto pasa página, como en el manuscrito', () => {
        const onTapAt = jest.fn();
        const r = render('**Una idea completa.**', onTapAt);
        const idea = r.root.findAllByType(Text).find((n) => n.props.children === 'Una idea completa.')!;
        act(() => idea.props.onPress({ nativeEvent: { pageX: 900 } }));
        expect(onTapAt).toHaveBeenCalledWith(900);
        // Sin esto el toque sobre el texto no llega al atril (RN no lo burbujea).
    });
});
