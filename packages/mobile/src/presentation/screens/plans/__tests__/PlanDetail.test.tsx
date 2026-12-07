import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';

import { PlanDetail } from '../PlanDetail';
import type { PlanBoard, PlanBoardItem } from '@/presentation/hooks/usePlanBoard';

// jest sube los mocks por encima de los imports.
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'es' } }),
}));
jest.mock('@expo/vector-icons', () => ({ MaterialIcons: () => null }));
jest.mock('expo-router', () => {
    const router = { push: jest.fn(), navigate: jest.fn() };
    return { __router: router, useRouter: () => router };
});
jest.mock('@/presentation/hooks/useMarkPreached', () => {
    const mark = jest.fn();
    return { __mark: mark, useMarkPreached: () => mark };
});
jest.mock('@/presentation/hooks/useNextSermon', () => {
    const state = { current: null as unknown, choice: null as unknown, pinned: false, pin: jest.fn() };
    return {
        __state: state,
        useNextSermon: () => ({
            choice: state.choice,
            plan: state.current,
            pinned: state.pinned,
            now: new Date(2026, 11, 7, 10).getTime(),
            pin: state.pin,
        }),
    };
});

const mark = (jest.requireMock('@/presentation/hooks/useMarkPreached') as { __mark: jest.Mock }).__mark;
const nextState = (
    jest.requireMock('@/presentation/hooks/useNextSermon') as {
        __state: { current: unknown; choice: unknown; pinned: boolean; pin: jest.Mock };
    }
).__state;

const TITULO_PLAN = 'Jonás';
const sermon = (id: string) => ({ id, title: id, status: 'published' as const, bibleReferences: [], tags: [], hasContent: true, timesPreached: 0 });
const semana = (week: number, extra: Partial<PlanBoardItem> = {}): PlanBoardItem => ({
    id: `w${week}`,
    week,
    title: `Semana ${week}`,
    passage: '',
    status: 'planned',
    ready: !!extra.sermon,
    preached: false,
    ...extra,
});

function plan(items: PlanBoardItem[]): PlanBoard {
    return {
        id: 'jonas',
        title: TITULO_PLAN,
        description: '',
        sermonIds: [],
        items,
        status: 'active',
        next: items.find((i) => !i.preached) ?? null,
        readyCount: items.filter((i) => i.ready).length,
        preachedCount: items.filter((i) => i.preached).length,
    };
}

function render(p: PlanBoard) {
    let tree!: ReactTestRenderer;
    act(() => {
        tree = create(<PlanDetail plan={p} standalone />);
    });
    const buttons = tree.root.findAllByType(TouchableOpacity);
    const byLabel = (label: string) => buttons.filter((b) => b.props.accessibilityLabel === label);
    return { tree, buttons, byLabel };
}

describe('las semanas del plan', () => {
    beforeEach(() => {
        mark.mockClear();
        nextState.pin.mockClear();
        nextState.current = null;
        nextState.choice = null;
        nextState.pinned = false;
    });

    it('UN SOLO botón principal por plan, aunque haya varias semanas escritas', () => {
        const p = plan([
            semana(1, { sermon: sermon('s1') }),
            semana(2, { sermon: sermon('s2') }),
            semana(3, { sermon: sermon('s3') }),
        ]);
        const { byLabel } = render(p);
        const todos = byLabel('plans:open_pulpit_a11y');
        expect(todos).toHaveLength(3);
        const rellenos = todos.filter((b) => StyleSheet.flatten(b.props.style).backgroundColor !== 'transparent');
        expect(rellenos).toHaveLength(1);
    });

    it('«Ya la prediqué» registra el sermón de ESA semana, en la fecha de la semana si ya pasó', () => {
        const p = plan([
            semana(1, { sermon: sermon('s1'), scheduledDate: new Date('2026-11-29') }),
            semana(2, { sermon: sermon('s2'), scheduledDate: new Date('2026-12-06') }),
        ]);
        const { byLabel } = render(p);
        const marcar = byLabel('plans:mark_preached_a11y');
        expect(marcar).toHaveLength(2);
        act(() => marcar[1].props.onPress());
        expect(mark).toHaveBeenCalledTimes(1);
        const [id, fecha] = mark.mock.calls[0] as [string, Date];
        expect(id).toBe('s2');
        expect([fecha.getFullYear(), fecha.getMonth() + 1, fecha.getDate(), fecha.getHours()]).toEqual([2026, 12, 6, 12]);
    });

    it('«Predicar este domingo» elige el sermón de esa semana', () => {
        const p = plan([semana(1, { sermon: sermon('s1') }), semana(2, { sermon: sermon('s2') })]);
        const { byLabel } = render(p);
        const elegir = byLabel('plans:pin_this_sunday_a11y');
        act(() => elegir[elegir.length - 1].props.onPress());
        expect(nextState.pin).toHaveBeenCalledWith(expect.objectContaining({ id: 's2' }));
    });

    it('la semana predicada no ofrece «Ya la prediqué»; la sin escribir no tiene botones', () => {
        const p = plan([semana(1, { sermon: sermon('s1'), preached: true }), semana(2)]);
        const { byLabel, tree } = render(p);
        expect(byLabel('plans:mark_preached_a11y')).toHaveLength(0);
        expect(byLabel('plans:open_pulpit_a11y')).toHaveLength(1);
        const textos = tree.root.findAllByType(Text).map((n) => n.props.children);
        expect(textos).toContain('plans:start_on_computer');
    });

    it('la semana que sigue en un plan que no es el del inicio dice «Lo que sigue», no «Este domingo»', () => {
        const { tree } = render(plan([semana(1, { sermon: sermon('s1') })]));
        const textos = JSON.stringify(tree.toJSON());
        expect(textos).toContain('plans:marker_next');
        expect(textos).not.toContain('plans:marker_this_sunday');
    });

    it('la semana elegida para este domingo se destaca, lleva el principal y no se vuelve a elegir', () => {
        const s2 = sermon('s2');
        const p = plan([semana(1, { sermon: sermon('s1') }), semana(2, { sermon: s2 })]);
        nextState.current = p;
        nextState.choice = { kind: 'sermon', sermon: s2, pinned: true };
        nextState.pinned = true;
        const { byLabel, tree } = render(p);
        expect(JSON.stringify(tree.toJSON())).toContain('plans:marker_this_sunday');
        const atriles = byLabel('plans:open_pulpit_a11y');
        const relleno = atriles.findIndex((b) => StyleSheet.flatten(b.props.style).backgroundColor !== 'transparent');
        expect(relleno).toBe(1);
        // Sólo la semana 1 ofrece «Predicar este domingo».
        expect(byLabel('plans:pin_this_sunday_a11y')).toHaveLength(1);
    });
});
