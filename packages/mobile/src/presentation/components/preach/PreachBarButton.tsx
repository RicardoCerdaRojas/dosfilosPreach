import React from 'react';
import { Pressable } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

/**
 * Un botón de la barra del atril: 44 × 44 pt de área táctil (lote «Domingo
 * seguro»). Los íconos medían 22–26 pt sin relleno y los márgenes entre ellos
 * no contaban para el toque: en vivo, con la vista en la congregación, se
 * erraba el botón.
 */
export const PREACH_BAR_BUTTON = 44;

/** Cuánto mantener apretado un botón con candado (el lápiz, predicando). */
export const BAR_LONG_PRESS_MS = 500;

interface Props {
    icon: keyof typeof MaterialIcons.glyphMap;
    label: string;
    onPress: () => void;
    onLongPress?: () => void;
    color: string;
    size?: number;
    /** Lo que VoiceOver agrega después del nombre (p. ej. cómo se activa). */
    hint?: string;
    selected?: boolean;
}

export function PreachBarButton({ icon, label, onPress, onLongPress, color, size = 24, hint, selected }: Props) {
    return (
        <Pressable
            onPress={onPress}
            onLongPress={onLongPress}
            delayLongPress={BAR_LONG_PRESS_MS}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityHint={hint}
            accessibilityState={selected === undefined ? undefined : { selected }}
            style={({ pressed }) => ({
                width: PREACH_BAR_BUTTON,
                height: PREACH_BAR_BUTTON,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.55 : 1,
            })}
        >
            <MaterialIcons name={icon} size={size} color={color} />
        </Pressable>
    );
}
