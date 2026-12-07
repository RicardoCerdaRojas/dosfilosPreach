import React from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

/** El área táctil mínima de Apple: 44 × 44 pt. */
export const MIN_TOUCH = 44;

interface Props {
    icon: keyof typeof MaterialIcons.glyphMap;
    /** Lo que VoiceOver dice: un botón con solo ícono no se nombra solo. */
    label: string;
    onPress: () => void;
    color: string;
    size?: number;
    disabled?: boolean;
    style?: StyleProp<ViewStyle>;
}

/**
 * Un botón de solo ícono con 44 × 44 pt de área táctil (lote «Legible y
 * accesible»). Las cabeceras usaban un ícono de 23 pt con 8 de relleno, o
 * sin relleno: 23–39 pt, y en el iPad apoyado en el atril se erraba.
 */
export function IconButton({ icon, label, onPress, color, size = 23, disabled, style }: Props) {
    return (
        <Pressable
            onPress={onPress}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={disabled ? { disabled } : undefined}
            style={({ pressed }) => [
                {
                    width: MIN_TOUCH,
                    height: MIN_TOUCH,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: disabled ? 0.4 : pressed ? 0.55 : 1,
                },
                style,
            ]}
        >
            <MaterialIcons name={icon} size={size} color={color} />
        </Pressable>
    );
}
