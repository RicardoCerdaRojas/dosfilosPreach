import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useAppTheme } from '@/core/theme/appTheme';
import { STUDY_COLUMN, useLayout } from '@/core/theme/layout';
import { offeredWeekIn } from '@/core/utils/nextSermon';
import { preachedLogDate, weekActions, weekMarker } from '@/core/utils/planWeek';
import { useMarkPreached } from '@/presentation/hooks/useMarkPreached';
import { useNextSermon } from '@/presentation/hooks/useNextSermon';
import type { PlanBoard } from '@/presentation/hooks/usePlanBoard';
import { useUIStore } from '@/presentation/state/ui.store';
import { EmptyState, SectionLabel } from '@/presentation/components/ui/kit';
import { PlanWeekCard } from './PlanWeekCard';

/**
 * El plan abierto: sus semanas en orden, con lo que se puede hacer con cada
 * una. Se usa en el panel derecho (tablet acostada) y como pantalla propia
 * (tablet parada o teléfono, ruta `/plan/[id]`).
 *
 * UNA SOLA SEMANA DESTACADA: la que el inicio ofrece para este domingo, si es
 * de este plan; si no, la que sigue en él. La misma respuesta que el inicio
 * (`useNextSermon`): antes Planes decía «Toca ahora» sobre una semana y el
 * inicio ofrecía otra.
 */
export function PlanDetail({ plan, standalone }: { plan: PlanBoard; standalone: boolean }) {
    const theme = useAppTheme();
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const { t } = useTranslation();
    const { gutter } = useLayout();
    const { choice, plan: current, pinned, now, pin } = useNextSermon();
    const markPreached = useMarkPreached();
    const showToast = useUIStore((s) => s.showToast);

    const isCurrent = current?.id === plan.id;
    const offeredId = offeredWeekIn(plan.items, choice, isCurrent ? (current?.next?.id ?? null) : null);
    const focusId = offeredId ?? plan.next?.id ?? null;
    const today = new Date(now);

    return (
        <ScrollView
            style={{ backgroundColor: theme.background }}
            contentContainerStyle={{
                paddingHorizontal: gutter,
                paddingTop: standalone ? 8 : insets.top + 24,
                paddingBottom: insets.bottom + 40,
            }}
        >
            <View style={{ width: '100%', maxWidth: STUDY_COLUMN, alignSelf: 'center' }}>
                <Text style={{ color: theme.textPrimary, fontSize: 24, lineHeight: 31 }} className="font-lexend-bold">
                    {plan.title}
                </Text>
                {plan.description ? (
                    <Text
                        style={{ color: theme.textSecondary, fontSize: 15, lineHeight: 23, marginTop: 8 }}
                        className="font-lexend"
                    >
                        {plan.description}
                    </Text>
                ) : null}

                <SectionLabel theme={theme} style={{ marginTop: 26, marginBottom: 10 }}>
                    {t('plans:sermons')}
                </SectionLabel>

                {plan.items.length === 0 ? (
                    <EmptyState theme={theme} title={t('plans:no_items')} hint={t('plans:no_items_hint')} />
                ) : (
                    plan.items.map((item) => {
                        const offered = item.id === offeredId;
                        const focus = item.id === focusId;
                        return (
                            <PlanWeekCard
                                key={item.id}
                                item={item}
                                marker={focus ? weekMarker(item.scheduledDate, today, offered, pinned) : null}
                                actions={weekActions({ hasSermon: !!item.sermon, preached: item.preached, focus, offered })}
                                onMarkPreached={() => {
                                    if (item.sermon) markPreached(item.sermon.id, preachedLogDate(item.scheduledDate, new Date()));
                                }}
                                onPinThisSunday={() => {
                                    if (!item.sermon) return;
                                    pin(item.sermon);
                                    showToast(t('plans:pinned_toast'), 'success', 6000, {
                                        label: t('plans:go_home'),
                                        onPress: () => router.navigate('/'),
                                    });
                                }}
                            />
                        );
                    })
                )}
            </View>
        </ScrollView>
    );
}
