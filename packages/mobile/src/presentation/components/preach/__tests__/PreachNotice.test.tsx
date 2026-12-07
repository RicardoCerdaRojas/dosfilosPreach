import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { Text } from 'react-native';
import { act, create } from 'react-test-renderer';

import { READING_MODES } from '@/core/theme/readingModes';
import { PreachNotice, usePreachNotice } from '../PreachNotice';

// Reanimated no corre en jest (sin módulo nativo): sus vistas son vistas.
jest.mock('react-native-reanimated', () => {
    const { View } = jest.requireActual<typeof import('react-native')>('react-native');
    const fade = { duration: () => undefined };
    return {
        __esModule: true,
        default: { View },
        FadeIn: fade,
        FadeOut: fade,
        cancelAnimation: () => undefined,
        useReducedMotion: () => false,
        useSharedValue: (value: number) => ({ value }),
        useAnimatedStyle: (fn: () => object) => fn(),
        withRepeat: (value: unknown) => value,
        withSequence: (...values: unknown[]) => values[values.length - 1],
        withTiming: (value: unknown) => value,
    };
});

const AVISO = 'Quedan 5 minutos';

describe('DOMINGO SEGURO: el aviso de tiempo se ve', () => {
    it('un aviso de tiempo enciende el borde y dice qué pasa, sin recibir toques', () => {
        let r!: ReturnType<typeof create>;
        act(() => {
            r = create(<PreachNotice notice={{ text: AVISO, tone: 'warning', id: 1 }} tokens={READING_MODES.atril} bottom={20} />);
        });
        expect(r.root.findAllByType(Text).map((t) => t.props.children)).toContain(AVISO);
        const raiz = r.root.findAll((n) => n.props.pointerEvents === 'none')[0]!;
        expect(raiz).toBeDefined();
        const borde = r.root.findAll((n) => [n.props.style].flat().some((st) => st?.borderWidth === 10));
        expect(borde.length).toBeGreaterThan(0);
        expect([borde[0]!.props.style].flat()[0].borderColor).toBe(READING_MODES.atril.timerWarn);
    });

    it('REGRESIÓN (ensayo, 2026-12-07): pasado el tiempo, el borde y el rótulo van en rojo, llenos', () => {
        let r!: ReturnType<typeof create>;
        act(() => {
            r = create(<PreachNotice notice={{ text: 'Se acabó', tone: 'over', id: 3 }} tokens={READING_MODES.claro} bottom={20} />);
        });
        const borde = r.root.findAll((n) => [n.props.style].flat().some((st) => st?.borderWidth === 10));
        expect([borde[0]!.props.style].flat()[0].borderColor).toBe(READING_MODES.claro.timerOver);
        const rotulo = r.root.findAll((n) => n.props.style?.borderRadius === 999)[0]!;
        expect(rotulo.props.style.backgroundColor).toBe(READING_MODES.claro.timerOver);
    });

    it('una indicación (el lápiz) no enciende el borde; sin aviso no hay nada', () => {
        let r!: ReturnType<typeof create>;
        act(() => {
            r = create(<PreachNotice notice={{ text: AVISO, tone: 'hint', id: 2 }} tokens={READING_MODES.claro} bottom={20} />);
        });
        expect(r.root.findAll((n) => [n.props.style].flat().some((st) => st?.borderWidth === 10))).toHaveLength(0);
        act(() => r.update(<PreachNotice notice={null} tokens={READING_MODES.claro} bottom={20} />));
        expect(r.toJSON()).toBeNull();
    });
});

describe('DOMINGO SEGURO: un solo aviso a la vez, sin perder el de tiempo', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });
    afterEach(() => {
        jest.useRealTimers();
    });
    const PISTA = 'Mantén presionado';

    it('la indicación del lápiz no pisa «Quedan 5 minutos»; después sí se muestra', () => {
        let api!: ReturnType<typeof usePreachNotice>;
        function Sonda() {
            api = usePreachNotice();
            return null;
        }
        let r!: ReturnType<typeof create>;
        act(() => {
            r = create(<Sonda />);
        });
        act(() => api.show(AVISO, 'warning'));
        act(() => api.show(PISTA, 'hint'));
        expect(api.notice?.text).toBe(AVISO);
        act(() => jest.advanceTimersByTime(8000));
        expect(api.notice).toBeNull();
        act(() => api.show(PISTA, 'hint'));
        expect(api.notice?.text).toBe(PISTA);
        act(() => r.unmount());
    });
});
