import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { splitByMatches } from '@dosfilos/domain';

import { ReadingModeTokens } from '@/core/theme/readingModes';
import { FACE_CLASS } from '@/core/theme/typography';
import type { DeliveryFace } from '@/core/theme/typography';
import type { BibleSearchResult } from '@/domain/bible/ports/IBibleVersionRepository';

interface Props {
    tokens: ReadingModeTokens;
    face: DeliveryFace;
    /** Hay búsqueda por palabra en curso (tres letras o más, y no es una cita). */
    searching: boolean;
    /** Se muestran las búsquedas recientes en vez de resultados. */
    showRecent: boolean;
    results: BibleSearchResult[];
    recentSearches: string[];
    onPickRecent: (query: string) => void;
    onOpenResult: (result: BibleSearchResult) => void;
}

/**
 * La lista bajo el buscador: lo último que se buscó, o los versículos que
 * coinciden, cada uno con su texto (buscar es una forma de leer, no un paso
 * previo a leer).
 */
export function BibleSearchResults({
    tokens,
    face,
    searching,
    showRecent,
    results,
    recentSearches,
    onPickRecent,
    onOpenResult,
}: Props) {
    const { t } = useTranslation();
    return (
        <>
            {results.length === 0 && searching ? (
                <Text style={{ color: tokens.textSecondary }} className={`${FACE_CLASS[face].regular} text-sm mt-4`}>
                    {t('bible:no_results')}
                </Text>
            ) : null}

            {/* Con menos de tres letras no hay búsqueda: en vez de una lista
                vacía, lo último que se buscó. */}
            {showRecent ? (
                <View className="mt-4">
                    <Text style={{ color: tokens.textSecondary }} className={`${FACE_CLASS[face].regular} text-xs mb-1`}>
                        {t('bible:search_hint')}
                    </Text>
                    <Text style={{ color: tokens.textSecondary }} className={`${FACE_CLASS[face].regular} text-xs mb-3`}>
                        {t('bible:reference_hint')}
                    </Text>
                    {recentSearches.length > 0 ? (
                        <>
                            <Text
                                style={{ color: tokens.textSecondary }}
                                className={`${FACE_CLASS[face].semibold} text-xs mb-2`}
                            >
                                {t('bible:recent_searches')}
                            </Text>
                            {recentSearches.map((recent) => (
                                <TouchableOpacity
                                    key={recent}
                                    onPress={() => onPickRecent(recent)}
                                    accessibilityRole="button"
                                    className="flex-row items-center"
                                    style={{ minHeight: 44 }}
                                >
                                    <Text
                                        style={{ color: tokens.textPrimary }}
                                        className={`${FACE_CLASS[face].regular} text-base`}
                                    >
                                        {recent}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </>
                    ) : null}
                </View>
            ) : null}

            {results.map((result, index) => (
                <TouchableOpacity
                    key={`${result.reference}-${index}`}
                    // La dirección viene EN el resultado: no hay que
                    // re-interpretar la referencia escrita, que es de donde
                    // salía el caer siempre en Génesis.
                    onPress={() => onOpenResult(result)}
                    accessibilityRole="button"
                    accessibilityLabel={result.reference}
                    className="py-3"
                    style={{ borderBottomWidth: 1, borderBottomColor: tokens.border }}
                >
                    <Text style={{ color: tokens.accent }} className={`${FACE_CLASS[face].semibold} text-xs mb-1`}>
                        {result.reference}
                    </Text>
                    <Text style={{ color: tokens.textPrimary }} className={`${FACE_CLASS[face].regular} text-base leading-6`}>
                        {/* Lo encontrado va resaltado: sin eso hay que releer
                            el versículo entero para ver por qué apareció. */}
                        {splitByMatches(result.text, result.ranges).map((part, i) =>
                            part.match ? (
                                <Text
                                    key={i}
                                    style={{ backgroundColor: tokens.highlightColors.yellow, color: tokens.textPrimary }}
                                    className={FACE_CLASS[face].semibold}
                                >
                                    {part.text}
                                </Text>
                            ) : (
                                <Text key={i}>{part.text}</Text>
                            ),
                        )}
                    </Text>
                </TouchableOpacity>
            ))}
        </>
    );
}
