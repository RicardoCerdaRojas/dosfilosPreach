import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

import type { ReadingModeTokens } from '@/core/theme/readingModes';

/**
 * Un botón de la barra del atril: 44 × 44 pt de área táctil (lote «Domingo
 * seguro»). Los íconos medían 22–26 pt sin relleno y los márgenes entre ellos
 * no contaban para el toque: en vivo, con la vista en la congregación, se
 * erraba el botón.
 */
export const PREACH_BAR_BUTTON = 44;

/**
 * Con nombre bajo el ícono la barra crece a 52 pt (iPad, 2026-12-07): siete
 * íconos solos no decían qué hacía cada uno, y el pastor no tiene cómo
 * descubrirlo en el púlpito.
 */
export const PREACH_BAR_CAPTIONED = 52;

/**
 * Desde este ancho los botones llevan su nombre. Con nombres, la barra entera
 * mide hasta ~700 pt en español (ensayo y sin conexión incluidos): entra en
 * cualquier iPad a pantalla completa, también el mini en vertical (744). En
 * una ventana más angosta (Split View, Stage Manager) quedan los íconos.
 */
export const CAPTIONS_MIN_WIDTH = 720;

/** Un teléfono acostado es ancho, pero no tiene alto para la barra crecida. */
export const CAPTIONS_MIN_SHORT_SIDE = 600;

/** ¿La barra lleva nombres? Sólo en un iPad, con ancho para todos. */
export function barCaptioned(width: number, height: number): boolean {
    return width >= CAPTIONS_MIN_WIDTH && Math.min(width, height) >= CAPTIONS_MIN_SHORT_SIDE;
}

/** El alto de la barra, sin la zona segura: la página lo descuenta. */
export function preachBarHeight(captioned: boolean): number {
    return captioned ? PREACH_BAR_CAPTIONED : PREACH_BAR_BUTTON;
}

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
    /** El nombre corto bajo el ícono. Sin él, sólo el ícono (teléfono). */
    caption?: string;
    /** Para el borde de un interruptor encendido (bosquejo, lápiz). */
    tokens?: ReadingModeTokens;
    /** No disponible ahora: se ve atenuado y no responde, pero conserva su lugar. */
    disabled?: boolean;
}

export function PreachBarButton({ icon, label, onPress, onLongPress, color, size = 24, hint, selected, caption, tokens, disabled }: Props) {
    const captioned = caption !== undefined;
    return (
        <Pressable
            onPress={onPress}
            onLongPress={onLongPress}
            delayLongPress={BAR_LONG_PRESS_MS}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityHint={hint}
            disabled={disabled}
            accessibilityState={selected === undefined && !disabled ? undefined : { selected, disabled }}
            style={({ pressed }) => ({
                minWidth: PREACH_BAR_BUTTON,
                height: captioned ? PREACH_BAR_CAPTIONED : PREACH_BAR_BUTTON,
                paddingHorizontal: captioned ? 6 : 0,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: disabled ? 0.35 : pressed ? 0.55 : 1,
            })}
        >
            {/* Encendido: un borde, no un relleno. Se ve igual en tinta
                electrónica, donde el color no existe. */}
            <View
                style={{
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: captioned ? 6 : 0,
                    paddingVertical: captioned ? 2 : 0,
                    borderRadius: 10,
                    // El borde está siempre, transparente si está apagado: al
                    // encenderse el botón no crece ni corre a sus vecinos.
                    borderWidth: 1.5,
                    borderColor: selected && tokens ? tokens.accent : 'transparent',
                }}
            >
                <MaterialIcons name={icon} size={captioned ? Math.min(size, 24) : size} color={color} />
                {captioned ? (
                    <Text
                        numberOfLines={1}
                        // El nombre ya lo dice accessibilityLabel: no repetirlo.
                        importantForAccessibility="no"
                        accessibilityElementsHidden
                        // La barra mide 52: la letra grande del sistema no puede
                        // desbordarla sobre el texto del sermón.
                        maxFontSizeMultiplier={1.15}
                        style={{ color, fontSize: 11, lineHeight: 14, marginTop: 1 }}
                        className="font-lexend-medium"
                    >
                        {caption}
                    </Text>
                ) : null}
            </View>
        </Pressable>
    );
}

/** Separa los grupos de la barra: reloj · vistas · herramientas. */
export function BarDivider({ tokens }: { tokens: ReadingModeTokens }) {
    return <View style={{ width: 1, height: 28, marginHorizontal: 8, backgroundColor: tokens.border }} />;
}

/** «Ensayo» en la barra: el pastor ve que esto no se registra como predicación. */
export function RehearsalBadge({ tokens, label }: { tokens: ReadingModeTokens; label: string }) {
    return (
        <View
            accessible
            accessibilityLabel={label}
            className="ml-2"
            style={{ borderWidth: 1, borderColor: tokens.accent, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 }}
        >
            <Text style={{ color: tokens.accent, fontSize: 14 }} className="font-lexend-semibold">
                {label}
            </Text>
        </View>
    );
}

/**
 * El botón que trae los controles cuando están ocultos (iPad, 2026-12-07).
 * Va en la esquina de arriba a la derecha: no tapa el texto (centrado) ni el
 * control de ventanas del iPad (arriba al centro). Discreto frente a la
 * congregación, pero con 44 pt de toque y contraste de control (≥ 3:1).
 * Tocar el centro sigue funcionando; esta es la salida que se ve.
 */
export function ShowControlsHandle({
    top,
    tokens,
    label,
    onPress,
}: {
    top: number;
    tokens: ReadingModeTokens;
    label: string;
    onPress: () => void;
}) {
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={({ pressed }) => ({
                position: 'absolute',
                top,
                right: 8,
                width: PREACH_BAR_BUTTON,
                height: PREACH_BAR_BUTTON,
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 20,
                opacity: pressed ? 0.55 : 1,
            })}
        >
            <MaterialIcons name="expand-more" size={26} color={tokens.textSecondary} />
        </Pressable>
    );
}
