import { describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import {
    barCaptioned,
    PREACH_BAR_BUTTON,
    PreachBarButton,
    preachBarHeight,
    ShowControlsHandle,
} from '../PreachBarButton';
import { READING_MODES } from '@/core/theme/readingModes';

jest.mock('@expo/vector-icons', () => ({ MaterialIcons: () => null }));

const tokens = READING_MODES.claro;
const LABEL = 'Ver el bosquejo';

function render(el: React.ReactElement): ReactTestRenderer {
    let tree!: ReactTestRenderer;
    act(() => {
        tree = create(el);
    });
    return tree;
}

const button = (props: Partial<React.ComponentProps<typeof PreachBarButton>> = {}) =>
    render(<PreachBarButton icon="format-list-bulleted" label={LABEL} onPress={() => undefined} color="#000" {...props} />);

describe('barra del atril con nombres (iPad 2026-12-07)', () => {
    it('con nombre: se lee bajo el ícono, VoiceOver dice la acción completa y el toque no baja de 44', () => {
        const tree = button({ caption: 'Bosquejo' });
        const pressable = tree.root.findByProps({ accessibilityLabel: LABEL });
        const style = StyleSheet.flatten(pressable.props.style({ pressed: false }));
        expect(style.height).toBe(preachBarHeight(true));
        expect(style.minWidth).toBeGreaterThanOrEqual(PREACH_BAR_BUTTON);
        expect(style.height).toBeGreaterThanOrEqual(PREACH_BAR_BUTTON);
        const caption = tree.root.findByType(Text);
        expect(caption.props.children).toBe('Bosquejo');
        expect(caption.props.accessibilityElementsHidden).toBe(true);
    });

    it('sin nombre (teléfono): sólo el ícono, 44 × 44', () => {
        const tree = button();
        expect(tree.root.findAllByType(Text)).toHaveLength(0);
        const style = StyleSheet.flatten(tree.root.findByProps({ accessibilityLabel: LABEL }).props.style({ pressed: false }));
        expect(style.height).toBe(PREACH_BAR_BUTTON);
        expect(preachBarHeight(false)).toBe(PREACH_BAR_BUTTON);
    });

    it('un interruptor encendido lleva borde de acento (se ve en tinta); apagado, el mismo borde transparente: no crece', () => {
        const ring = (selected: boolean) => {
            const tree = button({ caption: 'Bosquejo', selected, tokens });
            const pressable = tree.root.findByProps({ accessibilityLabel: LABEL });
            expect(pressable.props.accessibilityState).toEqual({ selected });
            return StyleSheet.flatten(pressable.props.children.props.style);
        };
        expect(ring(true)).toMatchObject({ borderWidth: 1.5, borderColor: tokens.accent });
        expect(ring(false)).toMatchObject({ borderWidth: 1.5, borderColor: 'transparent' });
    });

    it('no disponible (lápiz en bosquejo): atenuado, no responde, lo anuncia y conserva su lugar', () => {
        const onPress = jest.fn();
        const tree = button({ caption: 'Lápiz', disabled: true, onPress });
        const pressable = tree.root.findByProps({ accessibilityLabel: LABEL });
        expect(pressable.props.disabled).toBe(true);
        expect(pressable.props.accessibilityState).toMatchObject({ disabled: true });
        const style = StyleSheet.flatten(pressable.props.style({ pressed: false }));
        expect(style.opacity).toBeLessThan(0.5);
        expect(style.minWidth).toBe(PREACH_BAR_BUTTON);
    });

    it('la letra grande del sistema no desborda la barra de 52', () => {
        const caption = button({ caption: 'Bosquejo' }).root.findByType(Text);
        expect(caption.props.maxFontSizeMultiplier).toBeLessThanOrEqual(1.2);
    });

    it('nombres sólo en un iPad con ancho: no en un teléfono (ni acostado) ni en una ventana angosta', () => {
        expect(barCaptioned(744, 1133)).toBe(true); // iPad mini vertical
        expect(barCaptioned(1194, 834)).toBe(true); // iPad 11" horizontal
        expect(barCaptioned(393, 852)).toBe(false); // iPhone vertical
        expect(barCaptioned(932, 430)).toBe(false); // iPhone acostado
        expect(barCaptioned(678, 1024)).toBe(false); // Split View en un iPad grande
    });
});

describe('botón para volver a mostrar los controles', () => {
    it('se nombra, mide 44 × 44, va en la esquina derecha y al tocarlo los trae', () => {
        const onPress = jest.fn();
        const tree = render(<ShowControlsHandle top={8} tokens={tokens} label="Mostrar los controles" onPress={onPress} />);
        const handle = tree.root.findByProps({ accessibilityLabel: 'Mostrar los controles' });
        expect(handle.props.accessibilityRole).toBe('button');
        const style = StyleSheet.flatten(handle.props.style({ pressed: false }));
        expect(style).toMatchObject({ position: 'absolute', top: 8, width: 44, height: 44 });
        expect(style.right).toBeDefined();
        act(() => handle.props.onPress());
        expect(onPress).toHaveBeenCalledTimes(1);
    });
});
