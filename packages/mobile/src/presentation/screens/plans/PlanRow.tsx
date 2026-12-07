import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { AppTheme } from '@/core/theme/appTheme';
import type { PlanBoard } from '@/presentation/hooks/usePlanBoard';
import { Chip } from '@/presentation/components/ui/kit';

/** Una fila de la lista de planes, con su estado y su avance. */
export function PlanRow({
    plan,
    theme,
    active,
    onPress,
}: {
    plan: PlanBoard;
    theme: AppTheme;
    /** Es el plan abierto en el panel de al lado. */
    active: boolean;
    onPress: () => void;
}) {
    const { t } = useTranslation();

    return (
        <TouchableOpacity
            onPress={onPress}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={plan.title}
            activeOpacity={0.75}
            className="px-4 py-3.5 mb-2.5"
            style={{
                minHeight: 44,
                backgroundColor: active ? theme.accentSoft : theme.surface,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: active ? theme.accent : theme.border,
            }}
        >
            <Text
                style={{ color: theme.textPrimary, fontSize: 16, lineHeight: 22 }}
                className="font-lexend-semibold"
                numberOfLines={2}
            >
                {plan.title}
            </Text>
            <View className="flex-row items-center mt-2">
                <Chip
                    theme={theme}
                    tone={plan.status === 'active' ? 'accent' : plan.status === 'finished' ? 'positive' : 'neutral'}
                    label={t(`plans:status_${plan.status}`)}
                />
                <Text style={{ color: theme.textSecondary, fontSize: 12, marginLeft: 8 }} className="font-lexend">
                    {t('plans:preached_of_total', { preached: plan.preachedCount, total: plan.items.length })}
                </Text>
            </View>
        </TouchableOpacity>
    );
}
