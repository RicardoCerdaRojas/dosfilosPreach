import React from 'react';
import { Text, TouchableOpacity, View, type LayoutChangeEvent } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { ReadingModeTokens } from '@/core/theme/readingModes';
import { FACE_CLASS } from '@/core/theme/typography';
import type { DeliveryFace } from '@/core/theme/typography';

interface Props {
    tokens: ReadingModeTokens;
    face: DeliveryFace;
    topInset: number;
    /** «Juan 3»: abre el selector. */
    title: string;
    /** A dónde lleva «atrás» («Romanos 8»), o `null` sin historial. */
    backLabel: string | null;
    onBack: () => void;
    onPickPassage: () => void;
    fullWidth: boolean;
    onToggleFullWidth: () => void;
    parallel: boolean;
    onToggleParallel: () => void;
    onSearch: () => void;
    onSettings: () => void;
    penActive: boolean;
    onTogglePen: () => void;
    onLayout: (e: LayoutChangeEvent) => void;
}

/** Botón de ícono de la cabecera: 44 pt de lado aunque el ícono mida 22. */
function HeaderIcon({
    icon,
    label,
    active,
    tokens,
    onPress,
}: {
    icon: keyof typeof MaterialIcons.glyphMap;
    label: string;
    active?: boolean;
    tokens: ReadingModeTokens;
    onPress: () => void;
}) {
    return (
        <TouchableOpacity
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={active === undefined ? undefined : { selected: active }}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
            <MaterialIcons name={icon} size={22} color={active ? tokens.accent : tokens.textSecondary} />
        </TouchableOpacity>
    );
}

/**
 * Cabecera del lector: libro y capítulo abren el selector; la versión es un
 * interruptor, no una pantalla previa.
 *
 * «ATRÁS» VA PEGADO AL TÍTULO y dice a dónde lleva («Romanos 8»): después de
 * saltar a una cita, volver al texto que se estaba estudiando es lo que se
 * hace en el noventa por ciento de los casos, y una flecha sola no dice si
 * vuelve al capítulo anterior o al lugar de antes del salto.
 */
export function BibleReaderHeader({
    tokens,
    face,
    topInset,
    title,
    backLabel,
    onBack,
    onPickPassage,
    fullWidth,
    onToggleFullWidth,
    parallel,
    onToggleParallel,
    onSearch,
    onSettings,
    penActive,
    onTogglePen,
    onLayout,
}: Props) {
    const { t } = useTranslation();
    return (
        <View
            className="flex-row items-center px-4 pb-2"
            onLayout={onLayout}
            style={{ paddingTop: topInset + 6, borderBottomWidth: 1, borderBottomColor: tokens.border }}
        >
            {backLabel ? (
                <TouchableOpacity
                    onPress={onBack}
                    accessibilityRole="button"
                    accessibilityLabel={t('bible:back_to', { passage: backLabel })}
                    className="flex-row items-center rounded-full pl-2 pr-3 mr-3"
                    style={{ minHeight: 44, maxWidth: 220, borderWidth: 1, borderColor: tokens.border }}
                >
                    <MaterialIcons name="arrow-back" size={18} color={tokens.textSecondary} />
                    <Text
                        style={{ color: tokens.textSecondary, marginLeft: 4, flexShrink: 1 }}
                        className={`${FACE_CLASS[face].semibold} text-sm`}
                        numberOfLines={1}
                    >
                        {backLabel}
                    </Text>
                </TouchableOpacity>
            ) : null}

            <TouchableOpacity
                onPress={onPickPassage}
                accessibilityRole="button"
                accessibilityLabel={t('bible:pick_passage')}
                className="flex-row items-center"
                style={{ minHeight: 44, flexShrink: 1 }}
            >
                <Text style={{ color: tokens.textPrimary }} className={`${FACE_CLASS[face].semibold} text-xl`} numberOfLines={1}>
                    {title}
                </Text>
                <MaterialIcons name="expand-more" size={22} color={tokens.textSecondary} />
            </TouchableOpacity>

            <View className="flex-1" />

            {/* Columna medida o página entera. La columna es lo correcto
                para leer; el ancho completo sirve para mirar de un vistazo. */}
            <HeaderIcon
                icon={fullWidth ? 'format-align-justify' : 'format-align-center'}
                label={t('bible:full_width')}
                active={fullWidth}
                tokens={tokens}
                onPress={onToggleFullWidth}
            />
            <HeaderIcon icon="view-column" label={t('bible:parallel')} active={parallel} tokens={tokens} onPress={onToggleParallel} />
            <HeaderIcon icon="search" label={t('bible:search')} tokens={tokens} onPress={onSearch} />
            <HeaderIcon icon="tune" label={t('bible:reader_settings')} tokens={tokens} onPress={onSettings} />
            {/* Lápiz. La Biblia del pastor está escrita al margen. */}
            <HeaderIcon
                icon={penActive ? 'draw' : 'edit'}
                label={t('preach:pen')}
                active={penActive}
                tokens={tokens}
                onPress={onTogglePen}
            />
        </View>
    );
}
