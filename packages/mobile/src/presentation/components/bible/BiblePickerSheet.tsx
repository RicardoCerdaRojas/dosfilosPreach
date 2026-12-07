import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ReadingModeTokens } from '@/core/theme/readingModes';
import { FACE_CLASS } from '@/core/theme/typography';
import type { DeliveryFace } from '@/core/theme/typography';
import { booksByTestament, type PickerBook } from '@/core/utils/biblePicker';
import { getBookMetadata } from '@/domain/bible/utils/BibleMetadata';
import { BookGrid, NumberGrid } from './PickerGrid';

interface Props {
    visible: boolean;
    tokens: ReadingModeTokens;
    face: DeliveryFace;
    books: PickerBook[];
    bookId: string;
    chapter: number;
    versionId: string;
    /** Capítulo entero. Sin `onPickVerse`, tocar un capítulo ya elige. */
    onPick: (bookId: string, chapter: number) => void;
    /** Con esto el selector tiene un tercer paso: el versículo. */
    onPickVerse?: (bookId: string, chapter: number, verse: number) => void;
    verseCount?: (bookId: string, chapter: number) => number;
    onPickVersion: (versionId: string) => void;
    onClose: () => void;
}

const VERSIONS = [
    { id: 'rvr1960', label: 'RVR1960' },
    { id: 'asv', label: 'ASV' },
];

/** Desde este ancho de hoja, libros y números van lado a lado (todo iPad). */
const TWO_PANES_MIN = 700;

/**
 * Selector de pasaje: libro → capítulo → versículo.
 *
 * Era una pantalla ("biblioteca") y es un control: elegir un libro no es un
 * destino al que se viaja, es un ajuste del lector que ya está abierto.
 *
 * EN EL IPAD, DOS PANELES: los libros a la izquierda —partidos en Antiguo y
 * Nuevo Testamento, para que el ojo vaya directo a la mitad que corresponde—
 * y a la derecha los capítulos del libro elegido, que pasan a versículos al
 * tocar uno. Cambiar de libro no obliga a volver atrás. En pantalla angosta
 * (teléfono) son pasos, con «volver».
 */
export function BiblePickerSheet({
    visible,
    tokens,
    face,
    books,
    bookId,
    chapter,
    versionId,
    onPick,
    onPickVerse,
    verseCount,
    onPickVersion,
    onClose,
}: Props) {
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();
    const [sheetWidth, setSheetWidth] = useState(0);
    const [pendingBook, setPendingBook] = useState<string | null>(null);
    const [pendingChapter, setPendingChapter] = useState<number | null>(null);
    /** Sólo en pantalla angosta: qué paso se ve. */
    const [narrowStep, setNarrowStep] = useState<'books' | 'numbers'>('books');

    const twoPanes = sheetWidth >= TWO_PANES_MIN;
    const chosenId = pendingBook ?? bookId;
    const book = books.find((b) => b.id === chosenId);
    const groups = booksByTestament(books, (id) => getBookMetadata(id, versionId.toUpperCase())?.testament ?? null);
    const withVerses = !!onPickVerse && !!verseCount;
    const verses = book && pendingChapter !== null && verseCount ? verseCount(book.id, pendingChapter) : 0;

    const reset = () => {
        setPendingBook(null);
        setPendingChapter(null);
        setNarrowStep('books');
    };
    const close = () => {
        reset();
        onClose();
    };
    const pickBook = (id: string) => {
        setPendingBook(id);
        // Un libro de un solo capítulo (Judas, Filemón) salta a los versículos.
        const single = books.find((b) => b.id === id)?.chapters === 1;
        setPendingChapter(single && withVerses ? 1 : null);
        setNarrowStep('numbers');
    };
    const pickChapter = (n: number) => {
        if (!book) return;
        if (!withVerses) {
            reset();
            onPick(book.id, n);
            return;
        }
        setPendingChapter(n);
    };
    const pickWholeChapter = () => {
        if (!book || pendingChapter === null) return;
        reset();
        onPick(book.id, pendingChapter);
    };
    const pickVerse = (n: number) => {
        if (!book || pendingChapter === null) return;
        reset();
        onPickVerse?.(book.id, pendingChapter, n);
    };
    /** «Volver» del panel de números: de versículos a capítulos, o a los libros. */
    const back = () => {
        if (pendingChapter !== null && (book?.chapters ?? 0) > 1) setPendingChapter(null);
        else setNarrowStep('books');
    };

    const numbersTitle = book
        ? pendingChapter !== null
            ? t('bible:passage_chapter', { book: book.name, chapter: pendingChapter })
            : book.name
        : '';
    const showBack = twoPanes ? pendingChapter !== null && (book?.chapters ?? 0) > 1 : narrowStep === 'numbers';

    const numbersPane = book ? (
        <View style={{ flex: 1 }}>
            <View className="flex-row items-center" style={{ minHeight: 44, marginBottom: 8 }}>
                {showBack ? (
                    <TouchableOpacity
                        onPress={back}
                        accessibilityRole="button"
                        accessibilityLabel={t('bible:picker_back')}
                        style={{ width: 44, height: 44, justifyContent: 'center' }}
                    >
                        <MaterialIcons name="arrow-back" size={22} color={tokens.textSecondary} />
                    </TouchableOpacity>
                ) : null}
                <View style={{ flex: 1 }}>
                    <Text style={{ color: tokens.textPrimary }} className={`${FACE_CLASS[face].semibold} text-base`} numberOfLines={1}>
                        {numbersTitle}
                    </Text>
                    <Text style={{ color: tokens.textSecondary }} className={`${FACE_CLASS[face].regular} text-xs`}>
                        {pendingChapter !== null ? t('bible:pick_verse') : t('bible:chapter')}
                    </Text>
                </View>
                {pendingChapter !== null ? (
                    // El capítulo entero sigue a un toque: elegir versículo
                    // es la opción fina, no un peaje.
                    <TouchableOpacity
                        onPress={pickWholeChapter}
                        accessibilityRole="button"
                        className="px-4 rounded-full justify-center"
                        style={{ minHeight: 44, borderWidth: 1, borderColor: tokens.accent }}
                    >
                        <Text style={{ color: tokens.accent }} className={`${FACE_CLASS[face].semibold} text-sm`}>
                            {t('bible:whole_chapter')}
                        </Text>
                    </TouchableOpacity>
                ) : null}
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 12 }}>
                {pendingChapter !== null ? (
                    <NumberGrid
                        tokens={tokens}
                        face={face}
                        count={verses}
                        current={null}
                        labelFor={(n) => t('bible:passage_verse', { book: book.name, chapter: pendingChapter, verse: n })}
                        onPick={pickVerse}
                    />
                ) : (
                    <NumberGrid
                        tokens={tokens}
                        face={face}
                        count={book.chapters}
                        current={book.id === bookId ? chapter : null}
                        labelFor={(n) => t('bible:passage_chapter', { book: book.name, chapter: n })}
                        onPick={pickChapter}
                    />
                )}
            </ScrollView>
        </View>
    ) : null;

    const booksPane = (
        <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12 }}>
            <BookGrid tokens={tokens} face={face} groups={groups} chosenId={chosenId} currentId={bookId} onPick={pickBook} />
        </ScrollView>
    );

    return (
        <Modal visible={visible} transparent animationType={tokens.animations ? 'fade' : 'none'} onRequestClose={close}>
            <Pressable className="flex-1 bg-black/40" onPress={close}>
                <Pressable
                    className="mt-auto rounded-t-3xl px-6 pt-5"
                    onPress={() => undefined}
                    onLayout={(e) => setSheetWidth(e.nativeEvent.layout.width)}
                    style={{
                        backgroundColor: tokens.surface,
                        paddingBottom: insets.bottom + 16,
                        // Alto FIJO: con dos paneles que se desplazan cada uno
                        // por su cuenta, un alto que cambia con el contenido
                        // haría saltar la hoja al pasar de libro a versículos.
                        height: '84%',
                        width: '100%',
                        maxWidth: 1000,
                        alignSelf: 'center',
                    }}
                >
                    <View className="flex-row items-center mb-4">
                        <Text style={{ color: tokens.textPrimary }} className={`${FACE_CLASS[face].semibold} text-lg flex-1`}>
                            {t('bible:pick_passage')}
                        </Text>
                        {VERSIONS.map((version) => {
                            const active = version.id === versionId;
                            return (
                                <TouchableOpacity
                                    key={version.id}
                                    onPress={() => {
                                        // Lo elegido a medias tiene ids de la
                                        // otra versión: se empieza de nuevo.
                                        reset();
                                        onPickVersion(version.id);
                                    }}
                                    accessibilityRole="button"
                                    accessibilityLabel={version.label}
                                    accessibilityState={{ selected: active }}
                                    hitSlop={{ top: 6, bottom: 6 }}
                                    className="px-3 rounded-full ml-2 justify-center"
                                    style={{
                                        height: 32,
                                        backgroundColor: active ? tokens.accent : 'transparent',
                                        borderWidth: 1,
                                        borderColor: active ? tokens.accent : tokens.border,
                                    }}
                                >
                                    <Text style={{ color: active ? tokens.background : tokens.textPrimary }} className="font-lexend text-xs">
                                        {version.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                        <TouchableOpacity
                            onPress={close}
                            accessibilityRole="button"
                            accessibilityLabel={t('common:close')}
                            style={{ width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'center' }}
                        >
                            <MaterialIcons name="close" size={22} color={tokens.textSecondary} />
                        </TouchableOpacity>
                    </View>

                    {twoPanes ? (
                        <View style={{ flex: 1, flexDirection: 'row' }}>
                            <View style={{ flex: 3, paddingRight: 20, borderRightWidth: 1, borderRightColor: tokens.border }}>
                                {booksPane}
                            </View>
                            <View style={{ flex: 2, paddingLeft: 20 }}>{numbersPane}</View>
                        </View>
                    ) : narrowStep === 'numbers' && book ? (
                        numbersPane
                    ) : (
                        booksPane
                    )}
                </Pressable>
            </Pressable>
        </Modal>
    );
}
