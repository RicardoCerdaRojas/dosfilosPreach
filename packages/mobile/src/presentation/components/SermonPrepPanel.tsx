import React from 'react';
import { Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import type { AppTheme } from '@/core/theme/appTheme';
import { localDate, minutesSeconds, type SermonPrep } from '@/core/utils/sermonPrep';

interface Props {
    theme: AppTheme;
    prep: SermonPrep;
}

/**
 * «Para el domingo», en el detalle (lote «Preparar sin olvidos»): cuándo se
 * predica, cuánto dura, cuánto le toca a cada movimiento y cómo salió el
 * último ensayo. Los mismos números que el púlpito.
 */
export function SermonPrepPanel({ theme, prep }: Props) {
    const { t, i18n } = useTranslation();
    const day = prep.preachDay
        ? localDate(prep.preachDay).toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })
        : null;
    const rehearsal = prep.lastRehearsal;
    const rehearsalDay = rehearsal
        ? new Date(rehearsal.at).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })
        : null;

    const line = (icon: keyof typeof MaterialIcons.glyphMap, text: string) => (
        <View className="flex-row items-center mb-2">
            <MaterialIcons name={icon} size={17} color={theme.textSecondary} />
            <Text style={{ color: theme.textPrimary, fontSize: 15 }} className="font-lexend ml-2 flex-1">
                {text}
            </Text>
        </View>
    );

    return (
        <View
            style={{
                marginTop: 20,
                padding: 18,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: theme.border,
                backgroundColor: theme.surface,
            }}
        >
            <Text
                accessibilityRole="header"
                style={{ color: theme.textSecondary, fontSize: 13, letterSpacing: 0.6, marginBottom: 10 }}
                className="font-lexend-semibold"
            >
                {t('sermons:prep_title').toUpperCase()}
            </Text>
            {day ? line('event', t('sermons:prep_preach_day', { date: day })) : null}
            {line(
                'schedule',
                t(prep.chosen ? 'sermons:prep_duration_chosen' : 'sermons:prep_duration_from_text', { minutes: prep.targetMinutes }),
            )}
            {rehearsal && rehearsalDay
                ? line('history', t('sermons:prep_last_rehearsal', { time: minutesSeconds(rehearsal.totalSeconds), date: rehearsalDay }))
                : null}
            {prep.movements.length > 1 ? (
                <View style={{ marginTop: 8, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 10 }}>
                    {prep.movements.map((m) => (
                        <View key={m.slug} className="flex-row items-baseline py-1">
                            <Text style={{ color: theme.textSecondary, fontSize: 14 }} className="font-lexend flex-1" numberOfLines={1}>
                                {m.title}
                            </Text>
                            <Text
                                style={{ color: theme.textSecondary, fontSize: 14, fontVariant: ['tabular-nums'], marginLeft: 12 }}
                                className="font-lexend-semibold"
                            >
                                {t('sermons:prep_minutes', { minutes: m.minutes })}
                            </Text>
                        </View>
                    ))}
                </View>
            ) : null}
        </View>
    );
}
