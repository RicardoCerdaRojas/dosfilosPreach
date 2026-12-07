import React from 'react';
import { Text, TouchableOpacity, View, type ViewStyle } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { useAppTheme } from '@/core/theme/appTheme';
import { passageFromReference } from '@/core/utils/biblePassage';
import { useOpenPassage } from '@/presentation/hooks/useOpenPassage';

interface Props {
    references: readonly string[];
    style?: ViewStyle;
}

/** Alcance extra del toque: un renglón de 13 pt no llega a 44 por sí solo. */
const HIT_SLOP = { top: 14, bottom: 14, left: 4, right: 4 };

/**
 * Las citas de un sermón o de un plan, cada una un ENLACE a la Biblia.
 *
 * Se ven igual que antes —versalita en el color del acento, separadas por
 * un punto medio—, pero cada una abre la Biblia de la app en ese pasaje,
 * bajado y destacado. Antes había que abrir la Biblia y buscarlo a mano.
 *
 * La lectura de la cita es local (la tabla del dominio), sin abrir el texto
 * bíblico: el inicio no carga megas por mostrar un enlace. Lo que no se
 * entiende como cita («Romanos 1-3») queda como texto, sin prometer un
 * destino que no hay.
 */
export function PassageLinks({ references, style }: Props) {
    const theme = useAppTheme();
    const { t } = useTranslation();
    const openPassage = useOpenPassage();
    if (references.length === 0) return null;

    const textStyle = { color: theme.accent, fontSize: 13, letterSpacing: 0.6 };
    return (
        <View style={[{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }, style]}>
            <MaterialIcons name="menu-book" size={14} color={theme.accent} style={{ marginRight: 6 }} />
            {references.map((reference, index) => {
                const request = passageFromReference(reference);
                const label = reference.toUpperCase();
                return (
                    <View key={`${reference}-${index}`} style={{ flexDirection: 'row', alignItems: 'center' }}>
                        {index > 0 ? (
                            <Text style={textStyle} className="font-lexend-semibold">
                                {' · '}
                            </Text>
                        ) : null}
                        {request ? (
                            <TouchableOpacity
                                onPress={() => openPassage(request)}
                                accessibilityRole="link"
                                accessibilityLabel={t('bible:open_in_bible', { passage: reference })}
                                hitSlop={HIT_SLOP}
                            >
                                <Text
                                    style={[textStyle, { textDecorationLine: 'underline' }]}
                                    className="font-lexend-semibold"
                                >
                                    {label}
                                </Text>
                            </TouchableOpacity>
                        ) : (
                            <Text style={textStyle} className="font-lexend-semibold">
                                {label}
                            </Text>
                        )}
                    </View>
                );
            })}
        </View>
    );
}
