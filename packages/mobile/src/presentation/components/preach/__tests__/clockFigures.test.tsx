import { describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { Text } from 'react-native';
import { act, create, type ReactTestInstance } from 'react-test-renderer';
import type { MovementBudget } from '@dosfilos/domain';

import { READING_MODES } from '@/core/theme/readingModes';
import { PreachInstrumentPanel } from '../PreachInstrumentPanel';
import { PreachStatusBar } from '../PreachStatusBar';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, o?: { time?: string }) => (o?.time ? `${k}=${o.time}` : k) }),
}));
// Reanimated no corre en jest: el parpadeo queda fijo.
jest.mock('react-native-reanimated', () => {
    const { View: RNView } = jest.requireActual<typeof import('react-native')>('react-native');
    return {
        __esModule: true,
        default: { View: RNView },
        cancelAnimation: () => undefined,
        useReducedMotion: () => false,
        useSharedValue: (value: number) => ({ value }),
        useAnimatedStyle: (fn: () => object) => fn(),
        withRepeat: (value: unknown) => value,
        withSequence: (...values: unknown[]) => values[values.length - 1],
        withTiming: (value: unknown) => value,
    };
});

const tokens = READING_MODES.claro;
const BUDGETS: MovementBudget[] = [
    { slug: 'intro', title: 'Introducción', seconds: 60, pinned: false },
    { slug: 'p1', title: 'Primer punto', seconds: 300, pinned: false },
    { slug: 'p2', title: 'Segundo punto', seconds: 240, pinned: false },
];

const texts = (root: ReactTestInstance) => root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));
/** El fondo de la cifra: el `View` que envuelve el `Text` con el número. */
function figureBackground(root: ReactTestInstance, figure: string): string | undefined {
    const text = root.findAllByType(Text).find((n) => n.props.children === figure)!;
    return (text.parent as ReactTestInstance & { props: { style?: { backgroundColor?: string } } }).props.style?.backgroundColor;
}

function panel(props: Partial<React.ComponentProps<typeof PreachInstrumentPanel>>) {
    let r!: ReturnType<typeof create>;
    act(() => {
        r = create(
            <PreachInstrumentPanel
                tokens={tokens}
                fontSize={28}
                budgets={BUDGETS}
                elapsedSeconds={0}
                sectionSpentSeconds={0}
                readingIndex={0}
                pageIndex={0}
                pageCount={1}
                height={140}
                numbers
                {...props}
            />,
        );
    });
    return r.root;
}

function bar(props: Partial<React.ComponentProps<typeof PreachStatusBar>>) {
    let r!: ReturnType<typeof create>;
    act(() => {
        r = create(
            <PreachStatusBar
                tokens={tokens}
                budgets={BUDGETS}
                elapsedSeconds={0}
                targetSeconds={600}
                readingIndex={0}
                pageIndex={0}
                pageCount={1}
                running
                numbers
                {...props}
            />,
        );
    });
    return r.root;
}

describe('tablero: el reloj de la sección (ensayo del fundador, 2026-12-07)', () => {
    it('REGRESIÓN: al entrar atrasado a un movimiento, su reloj empieza en su tiempo, no en «+4:00» rojo', () => {
        // El horario decía que el primer punto terminaba a los 360 s; van 600.
        const root = panel({ elapsedSeconds: 600, sectionSpentSeconds: 10, readingIndex: 1 });
        expect(texts(root)).toEqual(expect.arrayContaining(['preach:clock_section', '4:50', 'Primer punto']));
        expect(figureBackground(root, '4:50')).toBe('transparent');
    });

    it('cerca del final, la cifra va sobre ámbar; pasada, sobre rojo y con «+»', () => {
        expect(figureBackground(panel({ sectionSpentSeconds: 250, readingIndex: 1 }), '0:50')).toBe(tokens.timerWarn);
        expect(figureBackground(panel({ sectionSpentSeconds: 330, readingIndex: 1 }), '+0:30')).toBe(tokens.timerOver);
        // Un movimiento de un minuto no avisa antes: el aviso llegaría casi al entrar.
        expect(figureBackground(panel({ sectionSpentSeconds: 50 }), '0:10')).toBe('transparent');
    });

    it('en la Lectura no se descuenta el tiempo de la introducción: se cuenta lo leído', () => {
        const root = panel({ onReading: true, sectionSpentSeconds: 65, elapsedSeconds: 400 });
        expect(texts(root)).toEqual(expect.arrayContaining(['preach:reading_label', '1:05']));
        expect(figureBackground(root, '1:05')).toBe('transparent');
    });
});

describe('el paso del reloj por modo', () => {
    it('por segundo en los modos de color; en tinta electrónica, por minuto (cada cambio refresca toda la pantalla)', () => {
        expect(texts(panel({ sectionSpentSeconds: 125, readingIndex: 1 }))).toContain('2:55');
        expect(texts(panel({ tokens: READING_MODES.eink, sectionSpentSeconds: 125, readingIndex: 1 }))).toContain('3:00');
    });
});

describe('franja de arriba: el sermón, rotulado', () => {
    it('dice que es el sermón y cuenta contra la duración, como los avisos', () => {
        const root = bar({ elapsedSeconds: 100 });
        expect(texts(root)).toEqual(expect.arrayContaining(['preach:clock_sermon', '8:20']));
        expect(figureBackground(root, '8:20')).toBe('transparent');
        // La duración manda, no la suma de los presupuestos (600 s aquí).
        expect(texts(bar({ elapsedSeconds: 100, targetSeconds: 900 }))).toContain('13:20');
    });

    it('al 80 % en ámbar; terminado, en rojo con «+»', () => {
        expect(figureBackground(bar({ elapsedSeconds: 480 }), '2:00')).toBe(tokens.timerWarn);
        expect(figureBackground(bar({ elapsedSeconds: 630 }), '+0:30')).toBe(tokens.timerOver);
        // Justo a la hora ya es pasado: «+0:00» en rojo.
        expect(figureBackground(bar({ elapsedSeconds: 600 }), '+0:00')).toBe(tokens.timerOver);
    });

    it('el desfase con palabras; en la Lectura no hay desfase y se nombra «Lectura»', () => {
        // Primera página del segundo punto: el plan esperaba 60 s; van 200.
        expect(texts(bar({ elapsedSeconds: 200, readingIndex: 1 }))).toContain('preach:drift_behind=2:20');
        expect(texts(bar({ elapsedSeconds: 0, readingIndex: 2 }))).toContain('preach:drift_ahead=6:00');
        const lectura = texts(bar({ elapsedSeconds: 200, onReading: true }));
        expect(lectura).toContain('preach:reading_label');
        expect(lectura.some((x) => x.startsWith('preach:drift'))).toBe(false);
    });

    it('la cifra sobre color usa el color del papel (contraste en los cinco modos)', () => {
        for (const mode of Object.values(READING_MODES)) {
            const root = bar({ tokens: mode, elapsedSeconds: 630 });
            const text = root.findAllByType(Text).find((n) => n.props.children === '+0:30')!;
            expect(text.props.style.color).toBe(mode.background);
        }
    });
});
