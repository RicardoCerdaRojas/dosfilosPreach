import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, {
    cancelAnimation,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withRepeat,
    withSequence,
    withTiming,
} from 'react-native-reanimated';
import type { TimeLevel } from '@dosfilos/domain';

import type { ReadingModeTokens } from '@/core/theme/readingModes';

/**
 * Las cifras del reloj del atril y su aviso que parpadea (iPad, 2026-12-07).
 *
 * El fundador ensayó y «no veía las marcas»: el aviso era un borde fino que
 * duraba unos segundos, y el número sólo cambiaba de color. Ahora, al llegar
 * cerca del límite o pasarlo, la cifra queda SOBRE UN FONDO de color (ámbar o
 * rojo) mientras dure el estado, y al entrar en él parpadea unas veces para
 * que se vea de reojo. Sin color (tinta electrónica) el fondo es negro y el
 * número blanco: se distingue por la forma.
 */
export const BLINK_TIMES = 5;
export const BLINK_HALF_MS = 420;

/**
 * Parpadea `BLINK_TIMES` veces cada vez que `trigger` cambia a un valor no
 * nulo; después queda fijo. Con «reducir movimiento» o sin `enabled`, fijo.
 */
export function useBlink(trigger: string | null, enabled: boolean) {
    const reduced = useReducedMotion();
    const opacity = useSharedValue(1);
    useEffect(() => {
        cancelAnimation(opacity);
        opacity.value = 1;
        if (!trigger || !enabled || reduced) return;
        opacity.value = withRepeat(
            withSequence(withTiming(0.15, { duration: BLINK_HALF_MS }), withTiming(1, { duration: BLINK_HALF_MS })),
            BLINK_TIMES,
            false,
        );
    }, [trigger, enabled, reduced, opacity]);
    return useAnimatedStyle(() => ({ opacity: opacity.value }));
}

/** El color de un estado; `null` cuando va bien. */
export function levelColor(tokens: ReadingModeTokens, level: TimeLevel): string | null {
    if (level === 'over') return tokens.timerOver;
    if (level === 'near') return tokens.timerWarn;
    return null;
}

interface Props {
    text: string;
    level: TimeLevel;
    tokens: ReadingModeTokens;
    fontSize: number;
    /** Color de la cifra cuando va bien. */
    okColor: string;
    /** Qué se mide (el movimiento): al cambiar, un estado nuevo vuelve a parpadear. */
    blinkKey: string;
    /** Lo que se lee, para VoiceOver: «Sermón: quedan 12:30». */
    accessibilityLabel?: string;
    /** Sin escalar con el texto del sistema: la franja tiene alto fijo. */
    fixedSize?: boolean;
}

export function PreachTimeFigure({ text, level, tokens, fontSize, okColor, blinkKey, accessibilityLabel, fixedSize }: Props) {
    const color = levelColor(tokens, level);
    const blink = useBlink(color ? `${level}:${blinkKey}` : null, tokens.alertBlink);
    return (
        <Animated.View style={blink} accessible accessibilityLabel={accessibilityLabel ?? text}>
            <View
                style={{
                    backgroundColor: color ?? 'transparent',
                    borderRadius: 8,
                    // Siempre con su margen: si no, al tomar color la cifra se
                    // corría y empujaba el resto de la franja.
                    paddingHorizontal: Math.round(fontSize * 0.3),
                }}
            >
                <Text
                    allowFontScaling={!fixedSize}
                    style={{
                        // Sobre el fondo de color, el del papel: contraste AA en
                        // los cinco modos (también ámbar claro sobre negro en Atril).
                        color: color ? tokens.background : okColor,
                        fontSize,
                        fontVariant: ['tabular-nums'],
                    }}
                    className="font-lexend-semibold"
                >
                    {text}
                </Text>
            </View>
        </Animated.View>
    );
}
