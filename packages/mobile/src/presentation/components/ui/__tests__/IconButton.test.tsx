import { describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { IconButton, MIN_TOUCH } from '../IconButton';
import { APP_DARK, APP_EINK, APP_LIGHT } from '@/core/theme/appTheme';

jest.mock('@expo/vector-icons', () => ({ MaterialIcons: () => null }));

const CERRAR = 'Cerrar';

function render(props: Partial<React.ComponentProps<typeof IconButton>> = {}) {
    let tree!: ReactTestRenderer;
    act(() => {
        tree = create(<IconButton icon="close" label={CERRAR} onPress={() => undefined} color="#000" {...props} />);
    });
    return tree.root.findByProps({ accessibilityLabel: CERRAR });
}

describe('IconButton: 44 pt y con nombre', () => {
    it('mide 44 × 44 aunque el ícono sea chico, y VoiceOver lo nombra', () => {
        const button = render({ size: 18 });
        const style = StyleSheet.flatten(button.props.style({ pressed: false }));
        expect(style.width).toBe(MIN_TOUCH);
        expect(style.height).toBe(MIN_TOUCH);
        expect(MIN_TOUCH).toBeGreaterThanOrEqual(44);
        expect(button.props.accessibilityRole).toBe('button');
    });

    it('desactivado: lo anuncia y no responde', () => {
        const onPress = jest.fn();
        const button = render({ disabled: true, onPress });
        expect(button.props.accessibilityState).toEqual({ disabled: true });
        expect(button.props.disabled).toBe(true);
    });
});

describe('lo elegido en tinta electrónica', () => {
    it('se marca con borde donde el relleno no se ve; en los demás temas no hay borde', () => {
        expect(APP_EINK.accentSoft).toBe(APP_EINK.surface);
        expect(APP_EINK.selectionOutline).toBe(APP_EINK.textPrimary);
        expect(APP_LIGHT.selectionOutline).toBe('transparent');
        expect(APP_DARK.selectionOutline).toBe('transparent');
    });
});
