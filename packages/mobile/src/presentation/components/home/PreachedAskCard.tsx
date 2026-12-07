import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { useAppTheme } from '@/core/theme/appTheme';
import { planDateLabel, planDay, planItemTitle } from '@/core/utils/planDisplay';
import { preachedAsk, preachedLogDate } from '@/core/utils/planWeek';
import { useMarkPreached } from '@/presentation/hooks/useMarkPreached';
import { usePlanBoard } from '@/presentation/hooks/usePlanBoard';
import { useReaderSettingsStore } from '@/presentation/state/readerSettings.store';
import { Card } from '@/presentation/components/ui/kit';

/**
 * «¿La predicaste el domingo 29 nov?», en el inicio, con Sí y No.
 *
 * El plan avanza con lo que se registra, y el pastor que predicó sin la
 * tablet no registra nada: el lunes el inicio le seguía ofreciendo el sermón
 * del domingo. Preguntar una vez, en el lugar donde mira, cuesta un toque.
 * «Sí» es lo mismo que «Ya la prediqué» en Planes (con «Deshacer»); «No» no
 * vuelve a preguntar por esa semana en esta tablet.
 */
export function PreachedAskCard({ now }: { now: number }) {
    const theme = useAppTheme();
    const { t, i18n } = useTranslation();
    const { plans, current } = usePlanBoard();
    const dismissed = useReaderSettingsStore((s) => s.dismissedAsks);
    const dismiss = useReaderSettingsStore((s) => s.dismissAsk);
    const markPreached = useMarkPreached();

    // El plan en curso primero; después los demás (la última semana de una
    // serie la cierra el calendario y deja de ser «el plan en curso»).
    const ordered = current ? [current, ...plans.filter((p) => p.id !== current.id)] : plans;
    const ask = preachedAsk(ordered, new Date(now), dismissed);
    if (!ask?.week.scheduledDate || !ask.week.sermon) return null;

    const { week, plan, key } = ask;
    const sermonId = ask.week.sermon.id;
    const scheduledDate = ask.week.scheduledDate;
    const weekday = planDay(scheduledDate).toLocaleDateString(i18n.language, { weekday: 'long' });
    const question = t('home:ask_preached', { weekday, date: planDateLabel(scheduledDate, i18n.language) });

    return (
        <Card theme={theme} style={{ padding: 18, marginTop: 14 }} accessibilityRole="summary">
            <View className="flex-row items-center">
                <MaterialIcons name="event-available" size={20} color={theme.accent} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={{ color: theme.textPrimary, fontSize: 16, lineHeight: 22 }} className="font-lexend-semibold">
                        {question}
                    </Text>
                    <Text style={{ color: theme.textSecondary, fontSize: 13, marginTop: 2 }} className="font-lexend" numberOfLines={1}>
                        {t('home:ask_preached_detail', { week: week.week, title: planItemTitle(week), plan: plan.title })}
                    </Text>
                </View>
            </View>
            <View className="flex-row items-center justify-end mt-3">
                <TouchableOpacity
                    onPress={() => dismiss(key)}
                    accessibilityRole="button"
                    accessibilityLabel={t('home:ask_preached_no_a11y')}
                    className="px-4 justify-center"
                    style={{ minHeight: 44 }}
                >
                    <Text style={{ color: theme.textSecondary, fontSize: 15 }} className="font-lexend-semibold">
                        {t('home:ask_no')}
                    </Text>
                </TouchableOpacity>
                {/* Con borde, no relleno: el botón principal del inicio es
                    «Abrir en el atril», y dos rellenos juntos compiten. */}
                <TouchableOpacity
                    onPress={() => markPreached(sermonId, preachedLogDate(scheduledDate, new Date()))}
                    accessibilityRole="button"
                    accessibilityLabel={t('home:ask_preached_yes_a11y', { date: planDateLabel(scheduledDate, i18n.language) })}
                    className="px-6 rounded-full justify-center ml-2"
                    style={{ minHeight: 44, borderWidth: 1.5, borderColor: theme.accent }}
                >
                    <Text style={{ color: theme.accent, fontSize: 15 }} className="font-lexend-semibold">
                        {t('home:ask_yes')}
                    </Text>
                </TouchableOpacity>
            </View>
        </Card>
    );
}
