import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { useAppTheme } from '@/core/theme/appTheme';
import { planItemTitle } from '@/core/utils/planDisplay';
import type { PlanBoard } from '@/presentation/hooks/usePlanBoard';
import { Card, SectionLabel } from '@/presentation/components/ui/kit';

/**
 * El plan que se está recorriendo, con las próximas semanas.
 *
 * Es la respuesta a "dónde voy" puesta al lado de "qué predico ahora". Y
 * muestra las que TODAVÍA NO ESTÁN ESCRITAS con su aviso: saltearlas dejaría
 * un plan que parece más corto de lo que es, y el domingo que viene no
 * desaparece porque el sermón no esté listo.
 *
 * Sin botón relleno: el principal del inicio es «Abrir en el atril», arriba.
 * Aquí las semanas se tocan como filas y «Ver todo» es texto.
 */
export function ActivePlanCard({ plan }: { plan: PlanBoard }) {
    const theme = useAppTheme();
    const router = useRouter();
    const { t } = useTranslation();

    // Desde lo que TOCA en adelante: lo que quedó atrás sin registrar ya pasó
    // y no es «lo que viene» (el plan mostraba las semanas 2, 3 y 4 a quien
    // iba por la 5).
    const from = plan.next ? plan.items.indexOf(plan.next) : 0;
    const upcoming = plan.items.slice(Math.max(0, from)).filter((item) => !item.preached).slice(0, 3);
    if (!upcoming.length) return null;

    return (
        <Card theme={theme} style={{ padding: 20, marginTop: 14 }}>
            <View className="flex-row items-center justify-between">
                <SectionLabel theme={theme}>
                    {t(plan.status === 'active' ? 'plans:active_plan' : 'plans:upcoming_plan')}
                </SectionLabel>
                <TouchableOpacity
                    onPress={() => router.push('/(tabs)/plans')}
                    accessibilityRole="button"
                    style={{ minHeight: 44, justifyContent: 'center', paddingLeft: 12 }}
                >
                    <Text style={{ color: theme.accent, fontSize: 13 }} className="font-lexend-semibold">
                        {t('home:view_all')}
                    </Text>
                </TouchableOpacity>
            </View>

            <Text
                style={{ color: theme.textPrimary, fontSize: 18, lineHeight: 24, marginTop: 10 }}
                className="font-lexend-semibold"
                numberOfLines={2}
            >
                {plan.title}
            </Text>
            <Text style={{ color: theme.textSecondary, fontSize: 12, marginTop: 4 }} className="font-lexend">
                {t('plans:preached_of_total', { preached: plan.preachedCount, total: plan.items.length })}
            </Text>

            <View style={{ marginTop: 14 }}>
                {upcoming.map((item) => (
                    <TouchableOpacity
                        key={item.id}
                        disabled={!item.sermon}
                        onPress={() => (item.sermon ? router.push(`/preach/${item.sermon.id}`) : undefined)}
                        accessibilityRole={item.sermon ? 'button' : undefined}
                        accessibilityLabel={`${t('plans:week', { week: item.week })}: ${planItemTitle(item)}`}
                        className="flex-row items-center py-2.5"
                        style={{ minHeight: 44, borderTopWidth: 1, borderTopColor: theme.border }}
                    >
                        <Text style={{ color: theme.textSecondary, fontSize: 12, width: 82 }} className="font-lexend">
                            {t('plans:week', { week: item.week })}
                        </Text>
                        <Text style={{ color: theme.textPrimary, fontSize: 14, flex: 1 }} className="font-lexend" numberOfLines={1}>
                            {planItemTitle(item)}
                        </Text>
                        {item.ready ? (
                            <MaterialIcons name="record-voice-over" size={17} color={theme.accent} />
                        ) : (
                            <Text style={{ color: theme.textSecondary, fontSize: 11 }} className="font-lexend">
                                {t('plans:not_written')}
                            </Text>
                        )}
                    </TouchableOpacity>
                ))}
            </View>
        </Card>
    );
}
