import { describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { buildReadingBlocks } from '@dosfilos/domain';

import { READING_MODES } from '@/core/theme/readingModes';
import { fingerTapAction } from '@/presentation/screens/sermons/preachGestures';
import { PreachSectionBody } from '../PreachSectionBody';
import { SelectableParagraph } from '../SelectableParagraph';
import { tapPoint } from '../inkGeometry';
import { createTapTargets, rectUnder, TapTargetsContext, type TapHit, type TapTarget, type TapTargets } from '../preachTapTargets';

/**
 * Con «sólo Apple Pencil» la capa de tinta tapa el texto y el dedo no llegaba
 * a las citas, referencias ni citas plegadas (revisión del atril). La
 * pantalla pregunta al registro qué hay bajo el dedo.
 */

const noop = () => undefined;

describe('rectUnder: qué hay bajo el dedo', () => {
    const rects: [string, { x: number; y: number; width: number; height: number }][] = [
        ['a', { x: 0, y: 0, width: 100, height: 40 }],
        ['b', { x: 100, y: 0, width: 30, height: 40 }],
        ['c', { x: 0, y: 40, width: 100, height: 40 }],
    ];
    const key = (x: number, y: number, slop?: number) => rectUnder(rects, x, y, slop)?.key ?? null;
    it('el rectángulo que contiene el punto, a distancia 0', () => {
        expect(rectUnder(rects, 50, 20)).toEqual({ key: 'a', distance: 0 });
        expect(key(115, 20)).toBe('b');
        expect(key(50, 60)).toBe('c');
    });
    it('el dedo no cae exacto: un poco afuera todavía cuenta, con su distancia', () => {
        expect(rectUnder(rects, 135, 20)).toEqual({ key: 'b', distance: 5 });
    });
    it('lejos de todo, nada', () => {
        expect(key(200, 20)).toBeNull();
        expect(key(50, 120)).toBeNull();
    });
    it('sin margen (una vista entera), sólo lo de adentro', () => {
        expect(key(135, 20, 0)).toBeNull();
    });
    it('REGRESIÓN: cuenta el borde, no el centro; la cita pegada al final de una palabra larga se alcanza', () => {
        // «Tarsis.[2]» 300–468 y «y» 468–491: el toque en 460 cae en la cita.
        const line: [string, { x: number; y: number; width: number; height: number }][] = [
            ['Tarsis.[2]', { x: 300, y: 0, width: 168, height: 40 }],
            ['y', { x: 468, y: 0, width: 23, height: 40 }],
        ];
        expect(rectUnder(line, 460, 20)?.key).toBe('Tarsis.[2]');
    });
    it('REGRESIÓN: 4 puntos dentro de una palabra larga del renglón de abajo no eligen la de arriba', () => {
        const two: [string, { x: number; y: number; width: number; height: number }][] = [
            ['cita', { x: 0, y: 0, width: 60, height: 40 }],
            ['larga', { x: 0, y: 40, width: 400, height: 40 }],
        ];
        expect(rectUnder(two, 30, 44)?.key).toBe('larga');
    });
});

describe('createTapTargets', () => {
    const hit = (target: TapTarget | null, distance = 0): TapHit => ({ target, distance });
    it('devuelve lo que abre la parte acertada, y nada cuando nadie acierta', async () => {
        const targets = createTapTargets();
        targets.register(async () => null);
        const off = targets.register(async (x) => (x > 10 ? hit({ kind: 'reference', reference: 'Juan 3:16' }) : null));
        await expect(targets.find(20, 0)).resolves.toEqual({ kind: 'reference', reference: 'Juan 3:16' });
        await expect(targets.find(5, 0)).resolves.toBeNull();
        off();
        await expect(targets.find(20, 0)).resolves.toBeNull();
    });
    it('REGRESIÓN: gana la parte más cercana, no la primera anotada', async () => {
        const targets = createTapTargets();
        targets.register(async () => hit({ kind: 'citation', ordinals: [1] }, 6));
        targets.register(async () => hit({ kind: 'apparatus', text: 'cerca' }, 0));
        await expect(targets.find(0, 0)).resolves.toEqual({ kind: 'apparatus', text: 'cerca' });
    });
    it('REGRESIÓN: una palabra común más cercana veta la cita del párrafo de al lado', async () => {
        const targets = createTapTargets();
        targets.register(async () => hit({ kind: 'citation', ordinals: [1] }, 4));
        targets.register(async () => hit(null, 0));
        await expect(targets.find(0, 0)).resolves.toBeNull();
    });
    it('un buscador que falla no tumba a los demás', async () => {
        const targets = createTapTargets();
        targets.register(() => Promise.reject(new Error('sin vista')));
        targets.register(async () => hit({ kind: 'apparatus', text: 'x' }));
        await expect(targets.find(0, 0)).resolves.toEqual({ kind: 'apparatus', text: 'x' });
    });
});

describe('tapPoint: sólo un toque abre algo', () => {
    it('un toque devuelve dónde bajó el dedo', () => {
        expect(tapPoint({ x: 100, y: 100 }, { x: 105, y: 108 })).toEqual({ x: 100, y: 100 });
    });
    it('REGRESIÓN: un arrastre corto (palma que se desliza) no es un toque', () => {
        expect(tapPoint({ x: 100, y: 100 }, { x: 100, y: 140 })).toBeNull();
        expect(tapPoint({ x: 100, y: 100 }, { x: 130, y: 100 })).toBeNull();
    });
});

describe('fingerTapAction: el dedo sobre la tinta', () => {
    const W = 900;
    it('sobre una cita, una referencia o una cita plegada, la abre', () => {
        expect(fingerTapAction('citation', 450, W, false)).toBe('citation');
        expect(fingerTapAction('reference', 450, W, true)).toBe('reference');
        expect(fingerTapAction('apparatus', 450, W, true)).toBe('apparatus');
    });
    it('sobre nada, navega como siempre', () => {
        expect(fingerTapAction(null, 450, W, true)).toBe('page');
    });
    it('predicando, los costados pasan página aunque caigan en una cita', () => {
        expect(fingerTapAction('citation', 850, W, true)).toBe('page');
        expect(fingerTapAction('apparatus', 30, W, true)).toBe('page');
    });
    it('preparando (reloj quieto), la cita del costado se abre', () => {
        expect(fingerTapAction('citation', 850, W, false)).toBe('citation');
    });
});

/** Las vistas simuladas de jest no miden: se les enseña dónde están en la ventana. */
function placeAt(r: ReactTestRenderer, x: number, y: number) {
    for (const n of r.root.findAll((m) => !!m.instance && typeof m.instance.measureInWindow === 'function')) {
        n.instance.measureInWindow = (cb: (x: number, y: number, w: number, h: number) => void) => cb(x, y, 600, 42);
    }
}

function renderParagraph(text: string, targets: TapTargets, withReferences = true) {
    const [block] = buildReadingBlocks(text);
    let r!: ReactTestRenderer;
    act(() => {
        r = create(
            <TapTargetsContext.Provider value={targets}>
                <SelectableParagraph
                    units={block!.units}
                    fontSize={30}
                    lineHeight={42}
                    color="#000"
                    selection={null}
                    selectionColor="#ff0"
                    styleAt={() => null}
                    onSelectionChange={noop}
                    onSelectionEnd={noop}
                    onTapAt={noop}
                    onPressCitation={noop}
                    onPressReference={withReferences ? noop : undefined}
                    faceClass=""
                />
            </TapTargetsContext.Provider>,
        );
    });
    // Cada palabra, 100 de ancho en un mismo renglón.
    const container = r.root.findAllByType(View).find((v) => typeof v.props.onTouchStart === 'function')!;
    container
        .findAllByType(View)
        .filter((v) => v !== container && typeof v.props.onLayout === 'function')
        .forEach((v, i) =>
            act(() => v.props.onLayout({ nativeEvent: { layout: { x: i * 100, y: 0, width: 100, height: 42 } } })),
        );
    return r;
}

describe('el párrafo se anota con sus citas y referencias', () => {
    it('el dedo sobre «[2]» encuentra la cita; sobre una palabra común, nada', async () => {
        const targets = createTapTargets();
        // Palabras: Jonás(0) huyó(1) a(2) Tarsis.[2](3)
        const r = renderParagraph('Jonás huyó a Tarsis.[2]', targets);
        placeAt(r, 50, 300);
        await expect(targets.find(50 + 350, 320)).resolves.toEqual({ kind: 'citation', ordinals: [2] });
        await expect(targets.find(50 + 150, 320)).resolves.toBeNull();
    });

    it('REGRESIÓN: mide al tocar; en el documento continuo el párrafo se desplazó', async () => {
        const targets = createTapTargets();
        const r = renderParagraph('Jonás huyó a Tarsis.[2]', targets);
        placeAt(r, 50, 300);
        placeAt(r, 50, -200);
        await expect(targets.find(50 + 350, -180)).resolves.toEqual({ kind: 'citation', ordinals: [2] });
        await expect(targets.find(50 + 350, 320)).resolves.toBeNull();
    });

    it('una referencia bíblica se encuentra si el párrafo las abre', async () => {
        const targets = createTapTargets();
        const r = renderParagraph('Lee Juan 3:16 hoy', targets);
        placeAt(r, 0, 0);
        await expect(targets.find(150, 20)).resolves.toEqual({ kind: 'reference', reference: 'Juan 3:16' });
        await expect(targets.find(350, 20)).resolves.toBeNull();
    });

    it('sin nada que abrir, el párrafo no se anota; al desmontarse, se borra', async () => {
        const targets = createTapTargets();
        const register = jest.spyOn(targets, 'register');
        const plain = renderParagraph('Jonás huyó a Tarsis.', targets);
        expect(register).not.toHaveBeenCalled();
        act(() => plain.unmount());

        const r = renderParagraph('Jonás huyó a Tarsis.[2]', targets);
        placeAt(r, 0, 0);
        await expect(targets.find(350, 20)).resolves.not.toBeNull();
        act(() => r.unmount());
        await expect(targets.find(350, 20)).resolves.toBeNull();
    });

    it('REGRESIÓN: al reusarse en otra página con menos palabras, no quedan posiciones viejas', async () => {
        const targets = createTapTargets();
        const [long] = buildReadingBlocks('uno dos tres cuatro cinco seis siete ocho');
        const [short] = buildReadingBlocks('Jonás huyó.[2]');
        const props = {
            fontSize: 30,
            lineHeight: 42,
            color: '#000',
            selection: null,
            selectionColor: '#ff0',
            styleAt: () => null,
            onSelectionChange: noop,
            onSelectionEnd: noop,
            onTapAt: noop,
            onPressCitation: noop,
            faceClass: '',
        };
        let r!: ReactTestRenderer;
        const words = () => {
            const container = r.root.findAllByType(View).find((v) => typeof v.props.onTouchStart === 'function')!;
            return container.findAllByType(View).filter((v) => v !== container && typeof v.props.onLayout === 'function');
        };
        act(() => {
            r = create(
                <TapTargetsContext.Provider value={targets}>
                    <SelectableParagraph units={long!.units} {...props} />
                </TapTargetsContext.Provider>,
            );
        });
        // Página 1: ocho palabras de 50 en un renglón.
        words().forEach((v, i) => act(() => v.props.onLayout({ nativeEvent: { layout: { x: i * 50, y: 0, width: 50, height: 42 } } })));
        act(() =>
            r.update(
                <TapTargetsContext.Provider value={targets}>
                    <SelectableParagraph units={short!.units} {...props} />
                </TapTargetsContext.Provider>,
            ),
        );
        // Página 2: «Jonás» 0–100 y «huyó.[2]» 100–200.
        words().forEach((v, i) => act(() => v.props.onLayout({ nativeEvent: { layout: { x: i * 100, y: 0, width: 100, height: 42 } } })));
        placeAt(r, 0, 0);
        // En 190 había quedado la palabra 3 de la página anterior (150–200),
        // de centro más cercano que «huyó.[2]».
        await expect(targets.find(190, 20)).resolves.toEqual({ kind: 'citation', ordinals: [2] });
    });

    it('sin registro (otra pantalla), el párrafo se dibuja igual', () => {
        const [block] = buildReadingBlocks('Jonás huyó a Tarsis.[2]');
        let r!: ReactTestRenderer;
        act(() => {
            r = create(
                <SelectableParagraph
                    units={block!.units}
                    fontSize={30}
                    lineHeight={42}
                    color="#000"
                    selection={null}
                    selectionColor="#ff0"
                    styleAt={() => null}
                    onSelectionChange={noop}
                    onSelectionEnd={noop}
                    onTapAt={noop}
                    onPressCitation={noop}
                    faceClass=""
                />,
            );
        });
        expect(r.root.findAllByType(Text).length).toBeGreaterThan(0);
    });
});

describe('la cita plegada se anota entera', () => {
    it('el dedo dentro de ella la abre; fuera, nada', async () => {
        const targets = createTapTargets();
        let r!: ReactTestRenderer;
        act(() => {
            r = create(
                <TapTargetsContext.Provider value={targets}>
                    <PreachSectionBody
                        blocks={buildReadingBlocks('> **Jonás 4:5** — 5 Y salió Jonás de la ciudad.')}
                        highlights={[]}
                        fontSize={30}
                        tokens={READING_MODES.claro}
                        senseLines={false}
                        face="lexend"
                        hangingIndent={false}
                        selection={null}
                        onSelectionChange={noop}
                        onSelectionEnd={noop}
                        onTapAt={noop}
                        onPressCitation={noop}
                        onPressApparatus={noop}
                        collapseQuotes
                    />
                </TapTargetsContext.Provider>,
            );
        });
        const quote = r.root.findAllByType(TouchableOpacity)[0]!;
        // La vista de la cita plegada: 600 × 42 en (24, 200).
        for (const n of quote.findAll((m) => !!m.instance && typeof m.instance.measureInWindow === 'function')) {
            n.instance.measureInWindow = (cb: (x: number, y: number, w: number, h: number) => void) => cb(24, 200, 600, 42);
        }
        await expect(targets.find(300, 220)).resolves.toMatchObject({ kind: 'apparatus' });
        await expect(targets.find(300, 260)).resolves.toBeNull();
        act(() => r.unmount());
    });
});
