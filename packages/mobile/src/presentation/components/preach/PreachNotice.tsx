import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import type { ReadingModeTokens } from '@/core/theme/readingModes';

/**
 * Avisos del atril que se VEN (lote «Domingo seguro»).
 *
 * - `time`: un aviso de tiempo (80 %, quedan 5 minutos, movimiento pasado).
 *   Antes eran solo vibración y el iPad no vibra: en el aparato del pastor no
 *   existían. Ahora el borde de la pantalla se enciende y un rótulo corto
 *   dice qué pasa. Se ve aunque los controles estén ocultos, y se va solo.
 * - `hint`: una indicación breve (el lápiz con candado), sin borde.
 *
 * No tapa lo que se va a leer: el rótulo va ABAJO, al centro, sobre el asomo
 * de la página siguiente o el tablero (arriba tapaba la primera línea:
 * revisión adversarial), y no recibe toques (los toques siguen pasando
 * página). VoiceOver lo anuncia.
 */
export type NoticeTone = 'warning' | 'light' | 'hint';

export interface Notice {
    text: string;
    tone: NoticeTone;
    /** Para que dos avisos iguales seguidos se vuelvan a mostrar. */
    id: number;
}

/** Cuánto queda a la vista cada aviso. */
// La indicación dura 5 s: con 3 s se iba a mitad de lectura (revisión del
// bosquejo, 2026-12-07).
export const NOTICE_MS: Record<NoticeTone, number> = { warning: 8000, light: 5000, hint: 5000 };

export function usePreachNotice() {
    const [notice, setNotice] = useState<Notice | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const counter = useRef(0);
    const current = useRef<NoticeTone | null>(null);
    const show = useCallback((text: string, tone: NoticeTone) => {
        // Una indicación no pisa un aviso de tiempo que sigue a la vista.
        if (tone === 'hint' && current.current && current.current !== 'hint') return;
        counter.current += 1;
        current.current = tone;
        AccessibilityInfo.announceForAccessibility(text);
        const id = counter.current;
        setNotice({ text, tone, id });
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
            current.current = null;
            setNotice((n) => (n?.id === id ? null : n));
        }, NOTICE_MS[tone]);
    }, []);
    useEffect(() => () => {
        if (timer.current) clearTimeout(timer.current);
    }, []);
    return { notice, show };
}

interface Props {
    notice: Notice | null;
    tokens: ReadingModeTokens;
    /** El margen seguro de abajo (la raya de inicio). */
    bottom: number;
}

export function PreachNotice({ notice, tokens, bottom }: Props) {
    if (!notice) return null;
    const color = notice.tone === 'warning' ? tokens.timerWarn : notice.tone === 'light' ? tokens.accent : tokens.textSecondary;
    // Sin animaciones (atril, tinta electrónica) el aviso aparece de golpe.
    // Se va siempre de golpe: un fundido de salida dejaba dos rótulos
    // encimados cuando uno reemplazaba al otro.
    const entering = tokens.animations ? FadeIn.duration(220) : undefined;
    return (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 30 }}>
            {notice.tone === 'hint' ? null : (
                <Animated.View
                    key={`frame-${notice.id}`}
                    entering={entering}
                    style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 6, borderColor: color }}
                />
            )}
            <Animated.View
                key={`label-${notice.id}`}
                entering={entering}
                style={{ position: 'absolute', bottom: bottom + 14, left: 24, right: 24, alignItems: 'center' }}
            >
                <View
                    style={{
                        backgroundColor: tokens.surface,
                        borderColor: color,
                        borderWidth: 2,
                        borderRadius: 999,
                        paddingHorizontal: 18,
                        paddingVertical: 8,
                        maxWidth: 640,
                    }}
                >
                    <Text style={{ color: tokens.textPrimary, fontSize: 18, textAlign: 'center' }} className="font-lexend-semibold">
                        {notice.text}
                    </Text>
                </View>
            </Animated.View>
        </View>
    );
}
