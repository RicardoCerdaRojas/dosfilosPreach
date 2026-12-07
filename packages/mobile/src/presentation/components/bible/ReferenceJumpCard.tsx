import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { ReadingModeTokens } from '@/core/theme/readingModes';
import { FACE_CLASS } from '@/core/theme/typography';
import type { DeliveryFace } from '@/core/theme/typography';

interface Props {
    tokens: ReadingModeTokens;
    face: DeliveryFace;
    /** La cita ya nombrada: «Juan 3:16–18». */
    label: string;
    /** El comienzo del pasaje, para saber antes de ir que es el que se quería. */
    preview: string;
    /**
     * Sólo el libro («Romanos», «Mal»): puede ser una palabra que se quería
     * buscar. Va más discreta, porque es una de dos lecturas posibles.
     */
    tentative: boolean;
    onPress: () => void;
}

/**
 * «Ir al pasaje»: lo escrito en el buscador era una cita.
 *
 * No salta solo mientras se escribe —«Juan 3» se vuelve «Juan 3:16» un
 * segundo después—: se ofrece arriba, con el texto del pasaje a la vista, y
 * se va con un toque o con Intro.
 */
export function ReferenceJumpCard({ tokens, face, label, preview, tentative, onPress }: Props) {
    const { t } = useTranslation();
    return (
        <TouchableOpacity
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={t('bible:open_passage', { passage: label })}
            accessibilityHint={preview}
            activeOpacity={0.75}
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: 56,
                marginTop: 14,
                paddingVertical: 12,
                paddingHorizontal: 14,
                borderRadius: 14,
                borderWidth: tentative ? 1 : 1.5,
                borderColor: tentative ? tokens.border : tokens.accent,
                backgroundColor: tokens.background,
            }}
        >
            <MaterialIcons name="menu-book" size={20} color={tentative ? tokens.textSecondary : tokens.accent} />
            <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={{ color: tokens.textSecondary }} className={`${FACE_CLASS[face].semibold} text-xs`}>
                    {t('bible:go_to_passage')}
                </Text>
                <Text style={{ color: tokens.textPrimary }} className={`${FACE_CLASS[face].semibold} text-base`}>
                    {label}
                </Text>
                {preview ? (
                    <Text
                        style={{ color: tokens.textSecondary, marginTop: 2 }}
                        className={`${FACE_CLASS[face].regular} text-sm`}
                        numberOfLines={2}
                    >
                        {preview}
                    </Text>
                ) : null}
            </View>
            <MaterialIcons name="arrow-forward" size={20} color={tentative ? tokens.textSecondary : tokens.accent} />
        </TouchableOpacity>
    );
}
