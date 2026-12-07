import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { ReadingModeTokens } from '@/core/theme/readingModes';

export type ExitKind = 'preaching' | 'rehearsal';

interface Props {
    kind: ExitKind;
    onChange: (kind: ExitKind) => void;
    tokens: ReadingModeTokens;
}

/**
 * «¿Fue una predicación o un ensayo?» (lote «Preparar sin olvidos»). El
 * ensayo no cuenta como predicado: su tiempo queda en el iPad para comparar.
 * Dos opciones a la vista, de 44 pt, la elegida rellena con el acento.
 */
export function ExitKindToggle({ kind, onChange, tokens }: Props) {
    const { t } = useTranslation();
    const option = (value: ExitKind, label: string) => {
        const selected = kind === value;
        return (
            <Pressable
                key={value}
                onPress={() => onChange(value)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={label}
                style={{
                    flex: 1,
                    minHeight: 44,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 999,
                    backgroundColor: selected ? tokens.accent : 'transparent',
                }}
            >
                <Text style={{ color: selected ? tokens.background : tokens.textPrimary, fontSize: 15 }} className="font-lexend-semibold">
                    {label}
                </Text>
            </Pressable>
        );
    };
    return (
        <View
            accessibilityRole="radiogroup"
            accessibilityLabel={t('preach:exit_kind_question')}
            className="flex-row mb-5"
            style={{ borderWidth: 1, borderColor: tokens.border, borderRadius: 999, padding: 3 }}
        >
            {option('preaching', t('preach:exit_kind_preaching'))}
            {option('rehearsal', t('preach:exit_kind_rehearsal'))}
        </View>
    );
}
