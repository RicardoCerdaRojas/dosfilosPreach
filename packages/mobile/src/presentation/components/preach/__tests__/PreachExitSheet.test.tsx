import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { TextInput, TouchableOpacity } from 'react-native';

import { PreachExitSheet } from '../PreachExitSheet';
import { READING_MODES } from '@/core/theme/readingModes';
import { useReaderSettingsStore } from '@/presentation/state/readerSettings.store';

// jest sube los mocks por encima de los imports.

jest.mock('@/presentation/hooks/useSermons', () => {
    const mutate = jest.fn();
    return { __mutate: mutate, useAddPreachingLog: () => ({ mutate }) };
});
jest.mock('@/presentation/hooks/useRehearsals', () => {
    const save = jest.fn();
    return { __save: save, useSaveRehearsal: () => ({ mutate: save }) };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));


const mutate = (jest.requireMock('@/presentation/hooks/useSermons') as { __mutate: jest.Mock<any> }).__mutate;
const save = (jest.requireMock('@/presentation/hooks/useRehearsals') as { __save: jest.Mock<any> }).__save;
const REPORTE = {
    rows: [{ slug: 'intro', title: 'Introducción', budgetSeconds: 300, actualSeconds: 420, driftSeconds: 120, overweight: true }],
    totalActual: 420,
    totalBudget: 1800,
};

function abrir(onLeave = jest.fn()) {
    let tree!: ReactTestRenderer;
    act(() => {
        tree = create(
            <PreachExitSheet
                visible
                tokens={READING_MODES.claro}
                report={{ rows: [], totalActual: 0, totalBudget: 0 }}
                sermonId="s1"
                elapsedSeconds={38 * 60}
                onClose={jest.fn()}
                onLeave={onLeave}
            />,
        );
    });
    const guardar = tree.root
        .findAllByType(TouchableOpacity)
        .find((n) => n.props.accessibilityLabel === 'preach:log_save')!;
    return { tree, guardar };
}

describe('registro al bajar del púlpito', () => {
    beforeEach(() => {
        mutate.mockClear();
        useReaderSettingsStore.setState({ lastPreachingPlace: '' });
    });

    it('REGRESIÓN: sin escribir el lugar se registra igual (el botón lo exigía)', () => {
        const onLeave = jest.fn();
        const { guardar } = abrir(onLeave);
        expect(guardar.props.disabled).toBeFalsy();
        act(() => guardar.props.onPress());
        expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ location: '', durationMinutes: 38 }));
        expect(onLeave).toHaveBeenCalled();
    });

    it('el lugar de la vez anterior viene escrito', () => {
        useReaderSettingsStore.setState({ lastPreachingPlace: 'Iglesia Central' });
        const { guardar } = abrir();
        act(() => guardar.props.onPress());
        expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ location: 'Iglesia Central' }));
    });

    it('la ocasión se registra si se escribe (T4), y no se recuerda para la próxima', () => {
        const { tree } = abrir();
        const ocasion = tree.root
            .findAllByType(TextInput)
            .find((n) => n.props.placeholder === 'preach:log_occasion')!;
        act(() => ocasion.props.onChangeText('  Retiro  '));
        const guardarAhora = tree.root
            .findAllByType(TouchableOpacity)
            .find((n) => n.props.accessibilityLabel === 'preach:log_save')!;
        act(() => guardarAhora.props.onPress());
        expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ occasion: 'Retiro' }));
    });

    it('un lugar nuevo queda recordado para la próxima', () => {
        const { tree } = abrir();
        const lugar = tree.root
            .findAllByType(TextInput)
            .find((n) => n.props.placeholder === 'preach:log_place')!;
        act(() => lugar.props.onChangeText('Retiro de jóvenes'));
        const guardarAhora = tree.root
            .findAllByType(TouchableOpacity)
            .find((n) => n.props.accessibilityLabel === 'preach:log_save')!;
        act(() => guardarAhora.props.onPress());
        expect(useReaderSettingsStore.getState().lastPreachingPlace).toBe('Retiro de jóvenes');
    });
});

describe('PREPARAR SIN OLVIDOS: ensayo o predicación', () => {
    beforeEach(() => {
        mutate.mockClear();
        save.mockClear();
    });
    const boton = (tree: ReactTestRenderer, label: string) =>
        tree.root.findAllByType(TouchableOpacity).find((n) => n.props.accessibilityLabel === label);

    function abrirEnsayo(initialKind?: 'rehearsal' | 'preaching') {
        const onLeave = jest.fn();
        let tree!: ReactTestRenderer;
        act(() => {
            tree = create(
                <PreachExitSheet
                    visible
                    tokens={READING_MODES.claro}
                    report={REPORTE as never}
                    sermonId="s1"
                    elapsedSeconds={1925}
                    onClose={jest.fn()}
                    onLeave={onLeave}
                    {...(initialKind ? { initialKind } : {})}
                />,
            );
        });
        return { tree, onLeave };
    }

    it('entrando a ensayar, guardar NO registra una predicación: guarda el ensayo con su informe', () => {
        const { tree, onLeave } = abrirEnsayo('rehearsal');
        expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
        act(() => boton(tree, 'preach:rehearsal_save')!.props.onPress());
        expect(mutate).not.toHaveBeenCalled();
        expect(save).toHaveBeenCalledWith(
            expect.objectContaining({ totalSeconds: 1925, budgetSeconds: 1800, rows: [{ slug: 'intro', title: 'Introducción', seconds: 420 }] }),
        );
        expect(onLeave).toHaveBeenCalled();
    });

    it('se puede cambiar a ensayo desde una predicación (y de vuelta)', () => {
        const { tree } = abrirEnsayo();
        const opcion = (label: string) => tree.root.findAll((n) => n.props.accessibilityRole === 'radio' && n.props.accessibilityLabel === label)[0]!;
        act(() => opcion('preach:exit_kind_rehearsal').props.onPress());
        expect(boton(tree, 'preach:log_save')).toBeUndefined();
        act(() => opcion('preach:exit_kind_preaching').props.onPress());
        act(() => boton(tree, 'preach:log_save')!.props.onPress());
        expect(mutate).toHaveBeenCalledTimes(1);
        expect(save).not.toHaveBeenCalled();
    });

    it('salir sin guardar un ensayo no escribe nada', () => {
        const { tree, onLeave } = abrirEnsayo('rehearsal');
        act(() => boton(tree, 'preach:exit_without_save')!.props.onPress());
        expect(mutate).not.toHaveBeenCalled();
        expect(save).not.toHaveBeenCalled();
        expect(onLeave).toHaveBeenCalled();
    });
});
