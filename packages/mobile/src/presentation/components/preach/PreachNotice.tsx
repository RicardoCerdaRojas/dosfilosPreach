import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import type { ReadingModeTokens } from '@/core/theme/readingModes';

import { useBlink } from './PreachTimeFigure';

/**
 * Avisos del atril que se VEN (lote «Domingo seguro»).
 *
 * - `warning` / `over`: un aviso de tiempo (el movimiento por terminar o
 *   pasado; el sermón al 80 %, a 5 minutos o terminado). Antes eran solo
 *   vibración y el iPad no vibra: en el aparato del pastor no existían. El
 *   borde de la pantalla se enciende (ámbar o rojo) y PARPADEA unas veces, y
 *   un rótulo lleno del mismo color dice qué pasa: un borde fijo y fino no se
 *   veía de reojo (ensayo del fundador, 2026-12-07). Se ve aunque los
 *   controles estén ocultos, y se va solo.
 * - `hint`: una indicación breve (el lápiz con candado), sin borde.
 *
 * No tapa lo que se va a leer: el rótulo va ABAJO, al centro, sobre el asomo
 * de la página siguiente o el tablero (arriba tapaba la primera línea:
 * revisión adversarial), y no recibe toques (los toques siguen pasando
 * página). VoiceOver lo anuncia.
 */
export type NoticeTone = 'warning' | 'over' | 'hint';

export interface Notice {
    text: string;
    tone: NoticeTone;
    /** Para que dos avisos iguales seguidos se vuelvan a mostrar. */
    id: number;
}

/** Cuánto queda a la vista cada aviso. */
// La indicación dura 5 s: con 3 s se iba a mitad de lectura (revisión del
// bosquejo, 2026-12-07).
export const NOTICE_MS: Record<NoticeTone, number> = { warning: 8000, over: 10000, hint: 5000 };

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
    const alert = notice !== null && notice.tone !== 'hint';
    // Hook antes de cualquier salida: parpadea con cada aviso nuevo.
    const blink = useBlink(alert ? `notice-${notice.id}` : null, tokens.alertBlink);
    if (!notice) return null;
    const color = notice.tone === 'over' ? tokens.timerOver : notice.tone === 'warning' ? tokens.timerWarn : tokens.textSecondary;
    // Sin animaciones (atril, tinta electrónica) el aviso aparece de golpe.
    // Se va siempre de golpe: un fundido de salida dejaba dos rótulos
    // encimados cuando uno reemplazaba al otro.
    const entering = tokens.animations ? FadeIn.duration(220) : undefined;
    return (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 30 }}>
            {alert ? (
                <Animated.View key={`frame-${notice.id}`} entering={entering} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
                    <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 10, borderColor: color }, blink]} />
                </Animated.View>
            ) : null}
            <Animated.View
                key={`label-${notice.id}`}
                entering={entering}
                style={{ position: 'absolute', bottom: bottom + 18, left: 24, right: 24, alignItems: 'center' }}
            >
                <View
                    style={{
                        // El aviso de tiempo, lleno de su color; la indicación, discreta.
                        backgroundColor: alert ? color : tokens.surface,
                        borderColor: color,
                        borderWidth: 2,
                        borderRadius: 999,
                        paddingHorizontal: 22,
                        paddingVertical: 10,
                        maxWidth: 640,
                    }}
                >
                    <Text
                        style={{ color: alert ? tokens.background : tokens.textPrimary, fontSize: alert ? 22 : 18, textAlign: 'center' }}
                        className="font-lexend-semibold"
                    >
                        {notice.text}
                    </Text>
                </View>
            </Animated.View>
        </View>
    );
}
