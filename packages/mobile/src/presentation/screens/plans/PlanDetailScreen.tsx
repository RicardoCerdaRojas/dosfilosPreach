import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { useAppTheme } from '@/core/theme/appTheme';
import { usePlanBoard } from '@/presentation/hooks/usePlanBoard';
import { EmptyState, Skeleton } from '@/presentation/components/ui/kit';
import { PlanDetail } from './PlanDetail';

/**
 * Un plan como pantalla propia (ruta `/plan/[id]`): con la tablet parada o
 * en el teléfono. Acostada, el mismo `PlanDetail` va en el panel de al lado
 * de la lista.
 */
export default function PlanDetailScreen() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const theme = useAppTheme();
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const { t } = useTranslation();
    const { plans, isLoading } = usePlanBoard();
    const plan = plans.find((p) => p.id === id) ?? null;

    return (
        <View className="flex-1" style={{ backgroundColor: theme.background }}>
            <View
                className="flex-row items-center px-3 pb-2"
                style={{ paddingTop: insets.top + 4, borderBottomWidth: 1, borderBottomColor: theme.border }}
            >
                <TouchableOpacity
                    onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/plans'))}
                    accessibilityRole="button"
                    accessibilityLabel={t('common:back')}
                    className="items-center justify-center active:opacity-60"
                    style={{ width: 44, height: 44 }}
                >
                    <MaterialIcons name="arrow-back" size={23} color={theme.textSecondary} />
                </TouchableOpacity>
                <Text
                    style={{ color: theme.textSecondary, fontSize: 14 }}
                    className="flex-1 font-lexend-semibold ml-1"
                    numberOfLines={1}
                >
                    {t('plans:title')}
                </Text>
            </View>

            {plan ? (
                <PlanDetail plan={plan} standalone />
            ) : isLoading ? (
                <View style={{ padding: 24 }}>
                    <Skeleton theme={theme} height={28} width="60%" />
                    {[0, 1, 2].map((i) => (
                        <Skeleton theme={theme} key={i} height={110} style={{ marginTop: 16 }} />
                    ))}
                </View>
            ) : (
                <View className="flex-1 justify-center">
                    <EmptyState theme={theme} title={t('plans:not_found')} />
                </View>
            )}
        </View>
    );
}
