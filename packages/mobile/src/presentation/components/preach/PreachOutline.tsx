import React from 'react';
import { Text, View } from 'react-native';
import type { OutlineItem } from '@dosfilos/domain';

import type { ReadingModeTokens } from '@/core/theme/readingModes';
import { FACE_CLASS, type DeliveryFace } from '@/core/theme/typography';

interface Props {
    items: OutlineItem[];
    tokens: ReadingModeTokens;
    fontSize: number;
    face: DeliveryFace;
    /** Toques sobre el texto: pasan página igual que en el manuscrito. */
    onTapAt: (pageX: number) => void;
}

/**
 * El movimiento en bosquejo (C7; rehecho el 2026-12-07): lo que el pastor no
 * puede olvidar, y nada más. Se deriva del manuscrito (`buildOutline`).
 *
 * Tres tamaños, para que la jerarquía se lea de un vistazo (antes toda
 * negrita salía igual de grande y confundía):
 * 1. la IDEA del punto y la frase para recordar: cuerpo pleno;
 * 2. subpuntos (numerados) y puntos: un poco menores;
 * 3. lo que sólo ubica (cita breve, lectura, apoyo, pie): chico y atenuado.
 * Los rótulos de sección van en versalitas del color del acento.
 */
export function PreachOutline({ items, tokens, fontSize, face, onTapAt }: Props) {
    const gap = fontSize * 0.5;
    const markerWidth = fontSize * 1.3;
    const tap = (e: { nativeEvent: { pageX: number } }) => onTapAt(e.nativeEvent.pageX);
    const regular = FACE_CLASS[face].regular;
    const semibold = FACE_CLASS[face].semibold;
    const small = fontSize * 0.68;

    return (
        <View>
            {items.map((item, i) => {
                const key = `${i}-${item.kind}`;
                const top = i === 0 ? 0 : undefined;
                switch (item.kind) {
                    case 'heading':
                        return (
                            <Text
                                key={key}
                                onPress={tap}
                                suppressHighlighting
                                style={{
                                    color: tokens.accent,
                                    fontSize: fontSize * 0.55,
                                    letterSpacing: 1.5,
                                    marginTop: top ?? gap * 1.8,
                                    marginBottom: gap * 0.6,
                                }}
                                className="font-lexend-semibold uppercase"
                            >
                                {item.text}
                            </Text>
                        );
                    case 'thesis':
                        return (
                            <Text
                                key={key}
                                onPress={tap}
                                suppressHighlighting
                                style={{ color: tokens.textPrimary, fontSize, lineHeight: fontSize * 1.3, marginTop: top ?? gap * 0.4, marginBottom: gap * 1.4 }}
                                className={semibold}
                            >
                                {item.text}
                            </Text>
                        );
                    case 'keyline':
                        return (
                            <View
                                key={key}
                                style={{
                                    borderLeftWidth: 4,
                                    borderLeftColor: tokens.accent,
                                    paddingLeft: fontSize * 0.55,
                                    marginTop: top ?? gap * 0.8,
                                    marginBottom: gap * 1.4,
                                }}
                            >
                                <Text
                                    onPress={tap}
                                    suppressHighlighting
                                    style={{ color: tokens.textPrimary, fontSize: fontSize * 0.92, lineHeight: fontSize * 1.25 }}
                                    className={semibold}
                                >
                                    {item.text}
                                </Text>
                            </View>
                        );
                    case 'idea':
                    case 'point': {
                        const isIdea = item.kind === 'idea';
                        const size = fontSize * (isIdea ? 0.86 : 0.78);
                        const marker = item.ordinal ? (isIdea ? item.ordinal : `${item.ordinal}.`) : isIdea ? null : '•';
                        return (
                            <View key={key} className="flex-row" style={{ marginTop: top, marginBottom: gap * 0.7 }}>
                                <Text
                                    style={{ color: isIdea ? tokens.accent : tokens.textSecondary, fontSize: size, lineHeight: size * 1.3, width: markerWidth }}
                                    className={semibold}
                                >
                                    {marker ?? ''}
                                </Text>
                                <Text
                                    onPress={tap}
                                    suppressHighlighting
                                    style={{ color: tokens.textPrimary, fontSize: size, lineHeight: size * 1.3, flex: 1 }}
                                    className={isIdea ? semibold : regular}
                                >
                                    {/* Una referencia cruzada: la cita en negrita y su versículo. */}
                                    {item.kind === 'point' && item.label ? (
                                        <>
                                            <Text className={semibold}>{item.label}</Text>
                                            {` · ${item.text}`}
                                        </>
                                    ) : (
                                        item.text
                                    )}
                                </Text>
                            </View>
                        );
                    }
                    case 'citation':
                        // Bajo su subpunto, alineada con el texto (no con el número).
                        return (
                            <Text
                                key={key}
                                onPress={tap}
                                suppressHighlighting
                                style={{
                                    color: tokens.textSecondary,
                                    fontSize: small,
                                    lineHeight: small * 1.35,
                                    marginLeft: markerWidth,
                                    marginTop: top ?? -gap * 0.3,
                                    marginBottom: gap * 0.8,
                                }}
                                className={regular}
                            >
                                {item.text}
                            </Text>
                        );
                    case 'verbatim': {
                        // La cita de autoridad se lee tal cual: legible, alineada
                        // con el texto y con un filete, no chica y atenuada.
                        const size = fontSize * 0.78;
                        return (
                            <Text
                                key={key}
                                onPress={tap}
                                suppressHighlighting
                                style={{
                                    color: tokens.textPrimary,
                                    fontSize: size,
                                    lineHeight: size * 1.35,
                                    marginLeft: markerWidth,
                                    paddingLeft: 12,
                                    borderLeftWidth: 2,
                                    borderLeftColor: tokens.border,
                                    marginTop: top ?? -gap * 0.2,
                                    marginBottom: gap * 0.8,
                                }}
                                className={regular}
                            >
                                {item.text}
                            </Text>
                        );
                    }
                    case 'reading':
                    case 'support':
                        return (
                            <Text
                                key={key}
                                onPress={tap}
                                suppressHighlighting
                                style={{ color: tokens.textSecondary, fontSize: small, lineHeight: small * 1.35, marginTop: top, marginBottom: gap * 0.6 }}
                                className={regular}
                            >
                                <Text className={semibold}>{item.label}</Text>
                                {item.text ? ` · ${item.text}` : ''}
                            </Text>
                        );
                    case 'cue':
                        return (
                            <Text
                                key={key}
                                onPress={tap}
                                suppressHighlighting
                                style={{ color: tokens.textSecondary, fontSize: fontSize * 0.74, lineHeight: fontSize * 1.05, marginTop: top, marginBottom: gap }}
                                className={regular}
                            >
                                {item.text}
                            </Text>
                        );
                }
            })}
        </View>
    );
}
