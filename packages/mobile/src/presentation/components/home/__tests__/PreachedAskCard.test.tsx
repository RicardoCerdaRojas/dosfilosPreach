import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { TouchableOpacity } from 'react-native';

import { PreachedAskCard } from '../PreachedAskCard';
import { useReaderSettingsStore } from '@/presentation/state/readerSettings.store';

// jest sube los mocks por encima de los imports.
jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'es' } }),
}));
jest.mock('@expo/vector-icons', () => ({ MaterialIcons: () => null }));
jest.mock('@/presentation/hooks/useMarkPreached', () => {
    const mark = jest.fn();
    return { __mark: mark, useMarkPreached: () => mark };
});
jest.mock('@/presentation/hooks/usePlanBoard', () => {
    const board = { plans: [] as unknown[], current: null as unknown };
    return { __board: board, usePlanBoard: () => board };
});

const mark = (jest.requireMock('@/presentation/hooks/useMarkPreached') as { __mark: jest.Mock }).__mark;
const board = (jest.requireMock('@/presentation/hooks/usePlanBoard') as { __board: { plans: unknown[]; current: unknown } }).__board;

// Lunes 7 de diciembre de 2026; el domingo 6 se predicó la semana 2 sin registrarla.
const NOW = new Date(2026, 11, 7, 10).getTime();
const JONAS = {
    id: 'jonas',
    title: 'Jonás',
    items: [
        { id: 'w1', week: 1, title: 'Huida', scheduledDate: new Date('2026-11-29'), preached: true, sermon: { id: 's1', title: 'Huida' } },
        { id: 'w2', week: 2, title: 'Tormenta', scheduledDate: new Date('2026-12-06'), preached: false, sermon: { id: 's2', title: 'Tormenta' } },
    ],
};

let montado: ReactTestRenderer | null = null;

function render() {
    let tree!: ReactTestRenderer;
    act(() => {
        tree = create(<PreachedAskCard now={NOW} />);
    });
    montado = tree;
    const byLabel = (label: string) => tree.root.findAllByType(TouchableOpacity).find((b) => b.props.accessibilityLabel === label);
    return { tree, byLabel };
}

describe('«¿La predicaste el domingo?» en el inicio', () => {
    beforeEach(() => {
        mark.mockClear();
        board.plans = [JONAS];
        board.current = JONAS;
        useReaderSettingsStore.setState({ dismissedAsks: [] });
    });
    afterEach(() => {
        act(() => montado?.unmount());
        montado = null;
    });

    it('«Sí» registra el sermón de esa semana en el domingo que pasó', () => {
        const { byLabel } = render();
        act(() => byLabel('home:ask_preached_yes_a11y')!.props.onPress());
        expect(mark).toHaveBeenCalledTimes(1);
        const [id, fecha] = mark.mock.calls[0] as [string, Date];
        expect(id).toBe('s2');
        expect([fecha.getMonth() + 1, fecha.getDate(), fecha.getDay(), fecha.getHours()]).toEqual([12, 6, 0, 12]);
    });

    it('«No» no vuelve a preguntar por esa semana, y queda guardado', () => {
        const { byLabel, tree } = render();
        act(() => byLabel('home:ask_preached_no_a11y')!.props.onPress());
        expect(mark).not.toHaveBeenCalled();
        expect(useReaderSettingsStore.getState().dismissedAsks).toEqual(['jonas/w2/20261206']);
        expect(tree.toJSON()).toBeNull();
    });

    it('con la semana registrada, no hay pregunta', () => {
        const alDia = { ...JONAS, items: JONAS.items.map((i) => ({ ...i, preached: true })) };
        board.plans = [alDia];
        board.current = alDia;
        expect(render().tree.toJSON()).toBeNull();
    });

    it('cerrar sesión olvida los «No» (son de la persona, no del aparato)', () => {
        useReaderSettingsStore.setState({ dismissedAsks: ['jonas/w2/20261206'] });
        useReaderSettingsStore.getState().resetPersonal();
        expect(useReaderSettingsStore.getState().dismissedAsks).toEqual([]);
    });
});
