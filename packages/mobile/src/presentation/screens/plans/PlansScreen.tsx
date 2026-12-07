import React, { useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useAppTheme } from '@/core/theme/appTheme';
import { useLayout } from '@/core/theme/layout';
import { orderPlansForList } from '@/core/utils/planDisplay';
import { usePlanBoard } from '@/presentation/hooks/usePlanBoard';
import { EmptyState, Skeleton } from '@/presentation/components/ui/kit';
import { PlanDetail } from './PlanDetail';
import { PlanRow } from './PlanRow';

/** Ancho de la lista de planes en panel dividido. */
const LIST_PANE = 300;

/**
 * Los planes de predicación.
 *
 * EL TABLERO RESPONDE "QUÉ PREDICO AHORA"; ESTA PANTALLA, "DÓNDE VOY". Son
 * preguntas distintas y hasta ahora sólo estaba contestada la primera: el
 * pastor que predica ocho domingos sobre Jonás no tenía forma de ver el
 * recorrido desde la tablet.
 *
 * Cada semana del plan se abre en el atril, se da por predicada o se elige
 * para este domingo (`PlanDetail`, `PlanWeekCard`).
 */
export default function PlansScreen() {
    const theme = useAppTheme();
    const insets = useSafeAreaInsets();
    const { t } = useTranslation();
    const { isSplit, gutter } = useLayout();

    const { plans, current, isLoading, error, refetch } = usePlanBoard();
    const [openId, setOpenId] = useState<string | null>(null);

    // Por ESTADO, no por fecha: un plan cerrado en marzo no tiene por qué
    // encabezar la lista en agosto sólo porque se creó después.
    const ordered = orderPlansForList(plans);

    // Abre en el plan en curso, que es el que se viene a mirar.
    const selectedId = openId ?? current?.id ?? ordered[0]?.id ?? null;
    const selected = ordered.find((p) => p.id === selectedId) ?? null;

    const header = (
        <View style={{ paddingHorizontal: isSplit ? 16 : gutter, paddingTop: 8, paddingBottom: 12 }}>
            <Text style={{ color: theme.textPrimary, fontSize: 26 }} className="font-lexend-bold">
                {t('plans:title')}
            </Text>
        </View>
    );

    if (isLoading) {
        return (
            <View
                className="flex-1"
                style={{ backgroundColor: theme.background, paddingTop: insets.top }}
            >
                {header}
                <View style={{ paddingHorizontal: gutter }}>
                    {[0, 1, 2].map((i) => (
                        <Skeleton theme={theme} key={i} height={78} style={{ marginTop: 12 }} />
                    ))}
                </View>
            </View>
        );
    }

    if (error && !ordered.length) {
        return (
            <View
                className="flex-1 justify-center"
                style={{ backgroundColor: theme.background, paddingTop: insets.top }}
            >
                <EmptyState
                    theme={theme}
                    title={t('common:load_failed')}
                    action={
                        <TouchableOpacity
                            onPress={refetch}
                            accessibilityRole="button"
                            className="px-6 py-3 rounded-full active:opacity-85"
                            style={{ backgroundColor: theme.accent }}
                        >
                            <Text style={{ color: theme.onAccent }} className="font-lexend-semibold">
                                {t('common:retry')}
                            </Text>
                        </TouchableOpacity>
                    }
                />
            </View>
        );
    }

    if (!ordered.length) {
        return (
            <View
                className="flex-1 justify-center"
                style={{ backgroundColor: theme.background, paddingTop: insets.top }}
            >
                <EmptyState
                    theme={theme}
                    title={t('plans:empty_title')}
                    hint={t('plans:empty_hint')}
                />
            </View>
        );
    }

    const list = (
        <View
            className="flex-1"
            style={{
                backgroundColor: theme.background,
                paddingTop: insets.top,
                width: isSplit ? LIST_PANE : undefined,
                borderRightWidth: isSplit ? 1 : 0,
                borderRightColor: theme.border,
            }}
        >
            {header}
            {/* Los planes cargaron pero la lista de sermones no: sin aviso,
                todas las semanas se veían «sin escribir» (revisión de A2). */}
            {error ? (
                <View style={{ paddingHorizontal: isSplit ? 16 : gutter }}>
                    <Text style={{ color: theme.warning, fontSize: 13 }} className="font-lexend mb-2">
                        {t('plans:sermons_unavailable')}
                    </Text>
                </View>
            ) : null}
            <ScrollView
                contentContainerStyle={{
                    paddingHorizontal: isSplit ? 16 : gutter,
                    paddingBottom: insets.bottom + 24,
                }}
            >
                {ordered.map((plan) => (
                    <PlanRow
                        key={plan.id}
                        plan={plan}
                        theme={theme}
                        active={isSplit && plan.id === selectedId}
                        onPress={() => setOpenId(plan.id)}
                    />
                ))}
            </ScrollView>
        </View>
    );

    const detail = selected ? <PlanDetail plan={selected} standalone={!isSplit} /> : null;

    if (!isSplit) {
        // En pantalla angosta el plan elegido va debajo de la lista: son pocos
        // planes, y partir esto en dos pantallas agregaría un viaje por nada.
        return (
            <View className="flex-1" style={{ backgroundColor: theme.background }}>
                <ScrollView>
                    {list}
                    {detail}
                </ScrollView>
            </View>
        );
    }

    return (
        <View className="flex-1 flex-row" style={{ backgroundColor: theme.background }}>
            {list}
            <View className="flex-1">{detail}</View>
        </View>
    );
}
