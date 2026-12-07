import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { useAppTheme } from '@/core/theme/appTheme';
import { planDateLabel, planItemTitle } from '@/core/utils/planDisplay';
import type { WeekActions, WeekMarker } from '@/core/utils/planWeek';
import type { PlanBoardItem } from '@/presentation/hooks/usePlanBoard';
import { Card, Chip } from '@/presentation/components/ui/kit';

interface Props {
    item: PlanBoardItem;
    /** La semana destacada del plan, y cómo se dice; `null` en las demás. */
    marker: WeekMarker | null;
    actions: WeekActions;
    onMarkPreached: () => void;
    onPinThisSunday: () => void;
}

/**
 * Una semana del plan: cuándo, qué, y lo que se puede hacer con ella.
 *
 * QUÉ SE PUEDE HACER CON CADA SERMÓN, Y POR QUÉ. El publicado se abre en el
 * atril, se da por predicado («Ya la prediqué») o se elige para este domingo.
 * El que está a medio escribir o sólo planeado NO se apaga en silencio: dice
 * dónde se termina. Un botón deshabilitado sin explicación se lee como una
 * falla de la app; uno que dice dónde seguir es una indicación.
 */
export function PlanWeekCard({ item, marker, actions, onMarkPreached, onPinThisSunday }: Props) {
    const theme = useAppTheme();
    const router = useRouter();
    const { t, i18n } = useTranslation();
    const sermon = item.sermon;
    const date = item.scheduledDate ? planDateLabel(item.scheduledDate, i18n.language) : null;

    return (
        <Card
            theme={theme}
            style={{
                padding: 16,
                marginBottom: 10,
                // La destacada se nota por el borde: en tinta el color solo no se ve.
                borderColor: marker ? theme.accent : theme.border,
                borderWidth: marker ? 2 : 1,
            }}
        >
            <View className="flex-row items-center">
                <Text style={{ color: theme.textSecondary, fontSize: 12, flexShrink: 1 }} className="font-lexend" numberOfLines={1}>
                    <Text className="font-lexend-semibold">{t('plans:week', { week: item.week })}</Text>
                    {date ? ` · ${date}` : ''}
                </Text>
                {marker ? (
                    <Text
                        style={{ color: marker === 'next' ? theme.textSecondary : theme.accent, fontSize: 12 }}
                        className="font-lexend-semibold ml-2"
                    >
                        · {t(`plans:marker_${marker}`)}
                    </Text>
                ) : null}
                <View className="flex-1" />
                {item.preached ? (
                    <Chip
                        theme={theme}
                        tone="positive"
                        label={t('sermons:preached')}
                        icon={<MaterialIcons name="check-circle" size={13} color={theme.positive} />}
                    />
                ) : null}
            </View>

            <Text style={{ color: theme.textPrimary, fontSize: 17, lineHeight: 23, marginTop: 6 }} className="font-lexend-semibold">
                {planItemTitle(item)}
            </Text>
            {item.passage ? (
                <Text style={{ color: theme.accent, fontSize: 12, marginTop: 3 }} className="font-lexend-semibold">
                    {item.passage.toUpperCase()}
                </Text>
            ) : null}

            {sermon ? (
                <View className="flex-row flex-wrap items-center mt-3">
                    {actions.pulpit ? (
                        <PulpitButton
                            primary={actions.pulpit === 'primary'}
                            label={t('home:open_pulpit')}
                            a11y={t('plans:open_pulpit_a11y', { week: item.week })}
                            onPress={() => router.push(`/preach/${sermon.id}`)}
                        />
                    ) : null}
                    {actions.read ? (
                        <TextAction label={t('sermons:read')} onPress={() => router.push(`/sermon/${sermon.id}`)} />
                    ) : null}
                    {actions.pinThisSunday ? (
                        <TextAction
                            icon="push-pin"
                            label={t('plans:pin_this_sunday')}
                            a11y={t('plans:pin_this_sunday_a11y', { week: item.week })}
                            onPress={onPinThisSunday}
                        />
                    ) : null}
                    {actions.markPreached ? (
                        <TextAction
                            icon="task-alt"
                            label={t('plans:mark_preached')}
                            a11y={t('plans:mark_preached_a11y', { week: item.week })}
                            onPress={onMarkPreached}
                        />
                    ) : null}
                </View>
            ) : (
                // Sin enlace a la web: para una cuenta sin plan puede terminar
                // en una página de pago, y las tiendas no lo permiten (B1).
                <View className="flex-row items-center px-1 py-3 mt-1">
                    <MaterialIcons name="laptop" size={16} color={theme.textSecondary} />
                    <Text style={{ color: theme.textSecondary, fontSize: 14 }} className="font-lexend ml-2">
                        {/* Hay borrador: falta terminarlo. El estado guardado
                            del plan se queda atrás (T4). */}
                        {item.draftId ? t('plans:finish_on_computer') : t('plans:start_on_computer')}
                    </Text>
                </View>
            )}
        </Card>
    );
}

/** «Abrir en el atril»: relleno en la semana destacada, con borde en las demás. */
function PulpitButton({ primary, label, a11y, onPress }: { primary: boolean; label: string; a11y: string; onPress: () => void }) {
    const theme = useAppTheme();
    const color = primary ? theme.onAccent : theme.accent;
    return (
        <TouchableOpacity
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={a11y}
            className="flex-row items-center px-5 rounded-full active:opacity-85 mr-1"
            style={{
                minHeight: 44,
                backgroundColor: primary ? theme.accent : 'transparent',
                borderWidth: 1.5,
                borderColor: theme.accent,
            }}
        >
            <MaterialIcons name="record-voice-over" size={17} color={color} />
            <Text style={{ color, fontSize: 14 }} className="font-lexend-semibold ml-2">
                {label}
            </Text>
        </TouchableOpacity>
    );
}

/** Acción de texto, con área de toque de 44 pt. */
function TextAction({
    label,
    onPress,
    icon,
    a11y,
}: {
    label: string;
    onPress: () => void;
    icon?: keyof typeof MaterialIcons.glyphMap;
    a11y?: string;
}) {
    const theme = useAppTheme();
    return (
        <TouchableOpacity
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={a11y ?? label}
            className="flex-row items-center px-3"
            style={{ minHeight: 44 }}
        >
            {icon ? <MaterialIcons name={icon} size={16} color={theme.textSecondary} style={{ marginRight: 6 }} /> : null}
            <Text style={{ color: theme.textSecondary, fontSize: 14 }} className="font-lexend-semibold">
                {label}
            </Text>
        </TouchableOpacity>
    );
}
