import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ReadingModeTokens } from '@/core/theme/readingModes';
import { FACE_CLASS } from '@/core/theme/typography';
import type { DeliveryFace } from '@/core/theme/typography';
import { gridLayout, numbersUpTo, type PickerBook } from '@/core/utils/biblePicker';

const GAP = 8;
/** Celda de número: más de 44 pt de lado, para el dedo y no para el cursor. */
const NUMBER_CELL = { minWidth: 54, height: 50 };
const BOOK_CELL = { minWidth: 132, height: 46 };

interface Cell {
    tokens: ReadingModeTokens;
    face: DeliveryFace;
    label: string;
    a11yLabel: string;
    /** Lo que está abierto en el lector: borde de acento. */
    current: boolean;
    /** Lo que se está eligiendo ahora: fondo de acento. */
    chosen: boolean;
    width: number;
    height: number;
    onPress: () => void;
}

function GridCell({ tokens, face, label, a11yLabel, current, chosen, width, height, onPress }: Cell) {
    return (
        <TouchableOpacity
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={a11yLabel}
            accessibilityState={{ selected: chosen || current }}
            style={{
                width,
                height,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 6,
                borderRadius: 10,
                borderWidth: current && !chosen ? 2 : 1,
                borderColor: chosen || current ? tokens.accent : tokens.border,
                backgroundColor: chosen ? tokens.accent : 'transparent',
            }}
        >
            <Text
                style={{ color: chosen ? tokens.background : tokens.textPrimary }}
                className={`${current || chosen ? FACE_CLASS[face].semibold : FACE_CLASS[face].regular} text-sm`}
                numberOfLines={1}
                adjustsFontSizeToFit
            >
                {label}
            </Text>
        </TouchableOpacity>
    );
}

/** Ancho medido del contenedor: la grilla se arma a la medida del iPad que rota. */
function useMeasuredWidth() {
    const [width, setWidth] = useState(0);
    return { width, onLayout: (e: { nativeEvent: { layout: { width: number } } }) => setWidth(e.nativeEvent.layout.width) };
}

/** Grilla de capítulos o de versículos. */
export function NumberGrid({
    tokens,
    face,
    count,
    current,
    labelFor,
    onPick,
}: {
    tokens: ReadingModeTokens;
    face: DeliveryFace;
    count: number;
    current: number | null;
    labelFor: (n: number) => string;
    onPick: (n: number) => void;
}) {
    const { width, onLayout } = useMeasuredWidth();
    const { cell } = gridLayout(width, NUMBER_CELL.minWidth, GAP);
    return (
        <View onLayout={onLayout} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
            {numbersUpTo(count).map((n) => (
                <GridCell
                    key={n}
                    tokens={tokens}
                    face={face}
                    label={String(n)}
                    a11yLabel={labelFor(n)}
                    current={n === current}
                    chosen={false}
                    width={cell || NUMBER_CELL.minWidth}
                    height={NUMBER_CELL.height}
                    onPress={() => onPick(n)}
                />
            ))}
        </View>
    );
}

/** Los libros, partidos en Antiguo y Nuevo Testamento, cada parte con su rótulo. */
export function BookGrid({
    tokens,
    face,
    groups,
    chosenId,
    currentId,
    onPick,
}: {
    tokens: ReadingModeTokens;
    face: DeliveryFace;
    groups: { old: PickerBook[]; new: PickerBook[] };
    chosenId: string;
    currentId: string;
    onPick: (bookId: string) => void;
}) {
    const { t } = useTranslation();
    const { width, onLayout } = useMeasuredWidth();
    const { cell } = gridLayout(width, BOOK_CELL.minWidth, GAP);
    const section = (key: 'old' | 'new', title: string) =>
        groups[key].length > 0 ? (
            <View key={key} style={{ marginBottom: 18 }}>
                <Text
                    style={{ color: tokens.textSecondary, marginBottom: 10 }}
                    className={`${FACE_CLASS[face].semibold} text-xs uppercase tracking-widest`}
                    accessibilityRole="header"
                >
                    {title}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
                    {groups[key].map((book) => (
                        <GridCell
                            key={book.id}
                            tokens={tokens}
                            face={face}
                            label={book.name}
                            a11yLabel={book.name}
                            current={book.id === currentId}
                            chosen={book.id === chosenId}
                            width={cell || BOOK_CELL.minWidth}
                            height={BOOK_CELL.height}
                            onPress={() => onPick(book.id)}
                        />
                    ))}
                </View>
            </View>
        ) : null;
    return (
        <View onLayout={onLayout}>
            {section('old', t('bible:old_testament_full'))}
            {section('new', t('bible:new_testament_full'))}
        </View>
    );
}
