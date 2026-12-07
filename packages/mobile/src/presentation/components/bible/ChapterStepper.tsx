import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { ReadingModeTokens } from '@/core/theme/readingModes';
import { FACE_CLASS } from '@/core/theme/typography';
import type { DeliveryFace } from '@/core/theme/typography';

interface Neighbor {
    bookName: string;
    chapter: number;
}

interface Props {
    tokens: ReadingModeTokens;
    face: DeliveryFace;
    previous: Neighbor | null;
    next: Neighbor | null;
    onPrevious: () => void;
    onNext: () => void;
    bottom: number;
}

/**
 * Capítulo anterior y siguiente, SIEMPRE a mano.
 *
 * Antes las flechas estaban al final del capítulo: para seguir leyendo había
 * que bajar hasta el último versículo, y para volver al anterior, también.
 * Ahora flotan abajo, al centro, con el nombre del destino («Hechos 1»):
 * después de Juan 21 no hay Juan 22, y la flecha lo dice en vez de apagarse.
 *
 * Los dos lados ocupan siempre su lugar —apagado si no hay a dónde ir— para
 * que el pulgar no tenga que buscarlos.
 */
export function ChapterStepper({ tokens, face, previous, next, onPrevious, onNext, bottom }: Props) {
    const { t } = useTranslation();
    const side = (neighbor: Neighbor | null, direction: 'previous' | 'next', onPress: () => void) => {
        const label = neighbor ? t('bible:passage_chapter', { book: neighbor.bookName, chapter: neighbor.chapter }) : '';
        return (
            <TouchableOpacity
                onPress={onPress}
                disabled={!neighbor}
                accessibilityRole="button"
                accessibilityLabel={
                    neighbor
                        ? t(direction === 'previous' ? 'bible:previous_chapter_to' : 'bible:next_chapter_to', { passage: label })
                        : t(direction === 'previous' ? 'bible:previous_chapter' : 'bible:next_chapter')
                }
                accessibilityState={{ disabled: !neighbor }}
                className="flex-row items-center"
                style={{ minHeight: 44, minWidth: 64, paddingHorizontal: 14, opacity: neighbor ? 1 : 0.35, justifyContent: 'center' }}
            >
                {direction === 'previous' ? <MaterialIcons name="chevron-left" size={24} color={tokens.textSecondary} /> : null}
                {neighbor ? (
                    <Text
                        style={{ color: tokens.textPrimary, maxWidth: 170 }}
                        className={`${FACE_CLASS[face].semibold} text-sm`}
                        numberOfLines={1}
                    >
                        {label}
                    </Text>
                ) : null}
                {direction === 'next' ? <MaterialIcons name="chevron-right" size={24} color={tokens.textSecondary} /> : null}
            </TouchableOpacity>
        );
    };

    return (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom, alignItems: 'center' }}>
            <View
                className="flex-row items-center rounded-full"
                style={{ backgroundColor: tokens.surface, borderWidth: 1, borderColor: tokens.border }}
            >
                {side(previous, 'previous', onPrevious)}
                <View style={{ width: 1, height: 24, backgroundColor: tokens.border }} />
                {side(next, 'next', onNext)}
            </View>
        </View>
    );
}
