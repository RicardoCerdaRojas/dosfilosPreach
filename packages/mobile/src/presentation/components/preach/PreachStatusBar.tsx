import React from 'react';
import { Text, View } from 'react-native';
import { expectedElapsed, sermonLevel, totalBudget } from '@dosfilos/domain';
import type { MovementBudget } from '@dosfilos/domain';

import { useTranslation } from 'react-i18next';

import { ReadingModeTokens } from '@/core/theme/readingModes';
import { formatWallTime } from '@/core/utils/wallTime';

import { PreachTimeFigure } from './PreachTimeFigure';

interface Props {
    tokens: ReadingModeTokens;
    budgets: MovementBudget[];
    elapsedSeconds: number;
    /**
     * La duración del sermón: lo que queda se cuenta contra ella, igual que
     * los avisos (antes contra la suma de los presupuestos, que con los pisos
     * de medio minuto podía ser otra cosa).
     */
    targetSeconds: number;
    /**
     * En la página de Lectura: no es un movimiento, así que se nombra
     * «Lectura» y no hay desfase (el plan no le asigna tiempo).
     */
    onReading?: boolean;
    readingIndex: number;
    pageIndex: number;
    pageCount: number;
    /** Muestra «página / total». En el documento continuo no hay páginas que contar. */
    showPages?: boolean;
    /** Cronómetro detenido: el reloj se muestra apagado, no en blanco. */
    running: boolean;
    /**
     * Con números o sólo la marca.
     *
     * Predicando, una cifra pide ser leída y leerla cuesta atención. El
     * predicador que ya sabe dónde va sólo necesita ver la marca moverse — y
     * el que quiere el dato exacto lo enciende.
     */
    numbers: boolean;
    /** Hora de término (C7): «hasta las 11:45» junto a lo que queda. */
    endAt?: number | null;
}

/**
 * Alto que ocupa la línea de vuelo, para descontarlo de la página. Las cifras
 * crecieron (lote «Domingo seguro»): a 13–15 pt no se leían a la distancia del
 * atril. Lo que queda va a 20 pt; lo demás, a 16. Sin escalar con el texto
 * del sistema: el alto es fijo y la página lo descuenta.
 */
export const FLIGHT_LINE_HEIGHT = { full: 44, slim: 12 } as const;
const MAIN_PT = 20;
const SIDE_PT = 16;

/** mm:ss, sin signo: el signo lo pone quien sabe qué significa. */
function clock(seconds: number): string {
    const value = Math.abs(Math.round(seconds));
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}

/**
 * La línea de vuelo: el estado del sermón en una franja de dos renglones.
 *
 * POR QUÉ EXISTE. El reloj y el avance vivían SÓLO dentro del tablero, así que
 * apagar el tablero dejaba al predicador sin la hora y sin saber por dónde va
 * — con un play y una pausa por toda información. El instrumento que no se
 * puede apagar es el que hay que poder mirar de reojo.
 *
 * QUÉ MUESTRA, Y POR QUÉ ESOS TRES NÚMEROS:
 *
 * 1. LO QUE QUEDA DEL SERMÓN, rotulado. Es la restricción dura del culto:
 *    nadie se pasa "del movimiento", se pasa de la hora. Cerca del final, en
 *    un fondo ámbar; pasado, en rojo y con «+» (PreachTimeFigure).
 * 2. EL DESFASE contra el plan en este punto del texto. Es el único número
 *    ACCIONABLE: «atrasado 2:10» significa recortar; «adelantado 1:30», que
 *    hay aire. Con palabras: un «+» suelto no se entendía. Sale de
 *    comparar el reloj con lo que el presupuesto esperaba a esta altura.
 * 3. DÓNDE VA: movimiento y página.
 *
 * Y abajo, dos marcas sobre la misma línea: dónde está en el TEXTO y dónde
 * está en el TIEMPO. Verlas separarse es ver el problema antes de que sea uno.
 */
export function PreachStatusBar({
    tokens,
    budgets,
    elapsedSeconds,
    targetSeconds,
    onReading = false,
    readingIndex,
    pageIndex,
    pageCount,
    showPages = true,
    running,
    numbers,
    endAt = null,
}: Props) {
    const { t } = useTranslation();
    const total = totalBudget(budgets);
    const remaining = targetSeconds - elapsedSeconds;
    const level = sermonLevel(elapsedSeconds, targetSeconds);
    // Al llegar justo a la hora ya es «pasado»: «+0:00» en rojo, no «0:00».
    const over = level === 'over';

    const expected = expectedElapsed(budgets, readingIndex, pageIndex, pageCount);
    const drift = elapsedSeconds - expected;
    // Medio minuto no es ir tarde: es hablar. El aviso empieza donde el
    // predicador podría hacer algo al respecto.
    const behind = !onReading && drift > 30;
    const ahead = !onReading && drift < -30;

    const timeRatio = total > 0 ? Math.min(1, Math.max(0, elapsedSeconds / total)) : 0;
    const textRatio = total > 0 ? Math.min(1, Math.max(0, expected / total)) : 0;

    const movement = budgets[Math.min(readingIndex, budgets.length - 1)];

    return (
        <View
            style={{
                paddingHorizontal: 22,
                paddingBottom: 6,
                opacity: running ? 1 : 0.55,
            }}
        >
            {numbers ? (
            <View className="flex-row items-baseline">
                {/* Qué número es: sin rótulo, «12:30» arriba y «2:10» abajo
                    no se distinguían (ensayo del fundador, 2026-12-07). */}
                <Text
                    allowFontScaling={false}
                    // VoiceOver lo dice con la cifra («Sermón: quedan 12:30»).
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                    style={{ color: tokens.textSecondary, fontSize: SIDE_PT, marginRight: 6 }}
                    className="font-lexend"
                >
                    {t('preach:clock_sermon')}
                </Text>
                <PreachTimeFigure
                    text={over ? `+${clock(remaining)}` : clock(remaining)}
                    level={level}
                    tokens={tokens}
                    fontSize={MAIN_PT}
                    okColor={tokens.textPrimary}
                    blinkKey="sermon"
                    fixedSize
                    accessibilityLabel={t(over ? 'preach:clock_sermon_over_a11y' : 'preach:clock_sermon_a11y', { time: clock(remaining) })}
                />

                {endAt !== null ? (
                    <Text
                        allowFontScaling={false}
                        style={{ color: tokens.textSecondary, fontSize: SIDE_PT, marginLeft: 6, fontVariant: ['tabular-nums'] }}
                        className="font-lexend"
                    >
                        {t('preach:end_time_until', { time: formatWallTime(endAt) })}
                    </Text>
                ) : null}

                {behind || ahead ? (
                    <Text
                        allowFontScaling={false}
                        style={{
                            color: behind ? tokens.timerOver : tokens.timerOk,
                            fontSize: SIDE_PT,
                            marginLeft: 10,
                            fontVariant: ['tabular-nums'],
                        }}
                        className="font-lexend-semibold"
                    >
                        {t(behind ? 'preach:drift_behind' : 'preach:drift_ahead', { time: clock(drift) })}
                    </Text>
                ) : null}

                <Text
                    allowFontScaling={false}
                    style={{ color: tokens.textSecondary, fontSize: SIDE_PT, marginLeft: 12, flex: 1 }}
                    numberOfLines={1}
                    className="font-lexend"
                >
                    {onReading ? t('preach:reading_label') : (movement?.title ?? '')}
                </Text>

                <Text
                    allowFontScaling={false}
                    style={{
                        color: tokens.textSecondary,
                        fontSize: SIDE_PT,
                        fontVariant: ['tabular-nums'],
                    }}
                    className="font-lexend"
                >
                    {showPages ? `${pageIndex + 1}/${pageCount}` : null}
                </Text>
            </View>
            ) : null}

            {/* Dos marcas sobre la misma línea: el texto y el reloj. */}
            <View
                style={{
                    height: 3,
                    marginTop: numbers ? 5 : 3,
                    borderRadius: 2,
                    backgroundColor: tokens.border,
                }}
            >
                <View
                    style={{
                        position: 'absolute',
                        left: 0,
                        width: `${textRatio * 100}%`,
                        height: 3,
                        borderRadius: 2,
                        backgroundColor: tokens.accent,
                    }}
                />
                <View
                    style={{
                        position: 'absolute',
                        left: `${timeRatio * 100}%`,
                        width: 2,
                        height: 9,
                        top: -3,
                        backgroundColor: over ? tokens.timerOver : tokens.textPrimary,
                    }}
                />
            </View>
        </View>
    );
}
