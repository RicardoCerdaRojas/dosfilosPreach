import React, { useEffect, useState } from 'react';
import {
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ReadingModeTokens } from '@/core/theme/readingModes';
import { FACE_CLASS } from '@/core/theme/typography';
import type { DeliveryFace } from '@/core/theme/typography';
import { BibleVersionFactory, passageLookup } from '@/data/repositories/bible/BibleVersionFactory';
import { AUTHOR_KEYS, bookIdsForScope, type SearchScope } from '@/domain/bible/utils/BibleScopes';
import {
    passageLabel,
    passagePreview,
    readReferenceQuery,
    resolvePassage,
    type PassageTarget,
} from '@/core/utils/biblePassage';
import { useReaderSettingsStore } from '@/presentation/state/readerSettings.store';
import { BibleSearchResults } from './BibleSearchResults';
import { ReferenceJumpCard } from './ReferenceJumpCard';

interface Props {
    visible: boolean;
    tokens: ReadingModeTokens;
    face: DeliveryFace;
    versionId: string;
    /** Libro abierto: es el ámbito más útil y por eso tiene chip propio. */
    currentBookId: string;
    currentBookName: string;
    /** Abre en el versículo exacto (o el rango de una cita), no sólo en el capítulo. */
    onOpen: (target: PassageTarget) => void;
    onClose: () => void;
}

/**
 * Búsqueda con CONTEXTO, no un índice de referencias.
 *
 * Una lista de "Salmo 23:4 · Jeremías 23:23" obliga a abrir cada una para
 * saber si servía. Acá cada resultado trae el versículo entero: buscar es una
 * forma de leer, no un paso previo a leer.
 *
 * Y si lo escrito es una CITA («Sal 119:105», «1 Co 13»), arriba aparece el
 * pasaje para ir directo: el pastor que sabe dónde está no tiene por qué
 * recorrer el selector libro por libro.
 */
/** Tope de resultados: más que esto no se lee, se refina la búsqueda. */
const RESULT_LIMIT = 40;

/**
 * Se piden UNO más de los que se muestran: es la única forma de saber si hay
 * más. Con el tope como detector, exactamente 40 decía «más de 40» (revisión
 * adversarial de C1).
 */
export function capResults<T>(found: T[], limit: number): { shown: T[]; more: boolean } {
    return { shown: found.slice(0, limit), more: found.length > limit };
}

export function BibleSearchSheet({
    visible,
    tokens,
    face,
    versionId,
    currentBookId,
    currentBookName,
    onOpen,
    onClose,
}: Props) {
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();
    const [query, setQuery] = useState('');
    const [scope, setScope] = useState<SearchScope>({ kind: 'all' });
    const recentSearches = useReaderSettingsStore((s) => s.recentSearches);
    const rememberSearch = useReaderSettingsStore((s) => s.rememberSearch);

    const repo = BibleVersionFactory.getByVersion(versionId);
    const trimmed = query.trim();

    // ¿Es una cita? El parser es el del dominio; sólo el libro («Romanos»)
    // es una cita POSIBLE y no apaga la búsqueda por palabra.
    const reference = readReferenceQuery(trimmed);
    const jump = reference ? resolvePassage(reference.request, passageLookup(versionId)) : null;
    const isCitation = !!reference && !reference.bookOnly;
    const jumpLabel = jump
        ? (() => {
              const name = repo.getBooks().find((b) => b.id === jump.bookId)?.name ?? jump.bookId;
              const { key, values } = passageLabel(name, jump);
              return t(key, values);
          })()
        : '';

    const scopeIds = repo ? bookIdsForScope(scope, repo.getBooks(), versionId) : null;
    // Sin debounce: con el índice (C1) cada búsqueda tarda 1-4 ms MEDIDO en
    // Node; en Hermes (sin JIT) no está medido.
    const searching = trimmed.length >= 3 && !isCitation;
    const { shown: results, more } = capResults(
        searching ? (repo?.search(trimmed, RESULT_LIMIT + 1, scopeIds ?? undefined) ?? []) : [],
        RESULT_LIMIT,
    );

    // El índice se arma al ABRIR la hoja (~300 ms en Node; en Hermes sin medir), no en la primera
    // tecla: así el pastor no ve el primer carácter trabarse.
    useEffect(() => {
        if (!visible || !repo) return;
        const timer = setTimeout(() => repo.warmSearch(), 50);
        return () => clearTimeout(timer);
    }, [visible, repo]);

    // Enter salta sólo con una cita de verdad: con un libro suelto («mar»,
    // «sal», «job») la palabra también es búsqueda, y el salto queda a un toque.
    const openJump = (fromEnter = false) => {
        if (!jump || (fromEnter && !isCitation)) return;
        rememberSearch(trimmed);
        onOpen(jump);
    };

    /** Chip de ámbito. El elegido lleva fondo, no sólo color. */
    const chip = (key: string, label: string, active: boolean, onPress: () => void) => (
        <TouchableOpacity
            key={key}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            hitSlop={{ top: 5, bottom: 5 }}
            className="px-3.5 rounded-full mr-2 justify-center"
            style={{
                height: 34,
                backgroundColor: active ? tokens.accent : tokens.background,
                borderWidth: 1,
                borderColor: active ? tokens.accent : tokens.border,
            }}
        >
            <Text
                style={{ color: active ? tokens.background : tokens.textSecondary }}
                className={`${FACE_CLASS[face].semibold} text-xs`}
            >
                {label}
            </Text>
        </TouchableOpacity>
    );

    return (
        <Modal visible={visible} transparent animationType={tokens.animations ? 'fade' : 'none'} onRequestClose={onClose}>
            {/* El teclado tapaba media lista: la hoja se levanta con él en vez
                de quedarse clavada al 80 % de la pantalla. */}
            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={onClose}>
                    <Pressable
                        onPress={() => undefined}
                        style={{
                            marginTop: 'auto',
                            borderTopLeftRadius: 24,
                            borderTopRightRadius: 24,
                            paddingHorizontal: 24,
                            paddingTop: 20,
                            backgroundColor: tokens.surface,
                            paddingBottom: insets.bottom + 16,
                            // Alto máximo, no alto fijo: con pocos resultados la
                            // hoja no tiene por qué ocupar la pantalla entera.
                            maxHeight: '86%',
                        }}
                    >
                        <View
                            style={{
                                alignSelf: 'center',
                                width: 44,
                                height: 4,
                                borderRadius: 2,
                                backgroundColor: tokens.border,
                                marginBottom: 16,
                            }}
                        />
                        <TextInput
                            value={query}
                            onChangeText={setQuery}
                            autoFocus
                            autoCorrect={false}
                            placeholder={t('bible:search_placeholder')}
                            placeholderTextColor={tokens.textSecondary}
                            accessibilityLabel={t('bible:search')}
                            // Intro con una cita escrita va al pasaje: es lo
                            // que haría cualquiera que sabe dónde está.
                            returnKeyType={isCitation ? 'go' : 'search'}
                            onSubmitEditing={() => openJump(true)}
                            style={{
                                color: tokens.textPrimary,
                                borderColor: tokens.border,
                                borderWidth: 1,
                                borderRadius: 12,
                                paddingHorizontal: 16,
                                paddingVertical: 12,
                            }}
                            className={`${FACE_CLASS[face].regular} text-base`}
                        />

                        {jump ? (
                            <ReferenceJumpCard
                                tokens={tokens}
                                face={face}
                                label={jumpLabel}
                                preview={passagePreview(repo.getChapterContent(jump.bookId, jump.chapter), jump)}
                                tentative={!isCitation}
                                onPress={() => openJump()}
                            />
                        ) : isCitation ? (
                            // Se entendió la cita pero el capítulo no existe:
                            // se dice, en vez de abrir otro o callar.
                            <Text
                                style={{ color: tokens.textSecondary }}
                                className={`${FACE_CLASS[face].regular} text-sm mt-4`}
                            >
                                {t('bible:passage_not_found')}
                            </Text>
                        ) : null}

                        {/* Ámbito. Buscar en los 66 libros sirve para recordar
                            una frase; para trabajar hay que poder acotar. Con
                            una cita no hay nada que acotar. */}
                        {isCitation ? null : (
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                keyboardShouldPersistTaps="handled"
                                // `flexGrow: 0` y alto propio: un ScrollView
                                // horizontal dentro de una columna se estira a
                                // todo lo alto que encuentre, y sus hijos con él.
                                style={{ flexGrow: 0, marginTop: 12 }}
                                contentContainerStyle={{ alignItems: 'center', paddingVertical: 6 }}
                            >
                                {chip('all', t('bible:scope_all'), scope.kind === 'all', () => setScope({ kind: 'all' }))}
                                {chip('book', currentBookName, scope.kind === 'book', () =>
                                    setScope({ kind: 'book', bookId: currentBookId }),
                                )}
                                {chip(
                                    'old',
                                    t('bible:old_testament_full'),
                                    scope.kind === 'testament' && scope.value === 'Old',
                                    () => setScope({ kind: 'testament', value: 'Old' }),
                                )}
                                {chip(
                                    'new',
                                    t('bible:new_testament_full'),
                                    scope.kind === 'testament' && scope.value === 'New',
                                    () => setScope({ kind: 'testament', value: 'New' }),
                                )}
                                {AUTHOR_KEYS.map((author) =>
                                    chip(author, t(`bible:author_${author}`), scope.kind === 'author' && scope.value === author, () =>
                                        setScope({ kind: 'author', value: author }),
                                    ),
                                )}
                            </ScrollView>
                        )}

                        {results.length > 0 ? (
                            <Text style={{ color: tokens.textSecondary }} className={`${FACE_CLASS[face].regular} text-xs mt-2`}>
                                {more
                                    ? t('bible:results_in_scope_more', { count: RESULT_LIMIT })
                                    : t('bible:results_in_scope', { count: results.length })}
                            </Text>
                        ) : null}

                        {scope.kind === 'author' && !isCitation ? (
                            // Se dice, no se sobreentiende: varias de estas
                            // atribuciones se discuten, y la interfaz no debería
                            // afirmar lo que el pastor no afirmaría predicando.
                            <Text style={{ color: tokens.textSecondary }} className={`${FACE_CLASS[face].regular} text-xs mt-1`}>
                                {t('bible:author_note')}
                            </Text>
                        ) : null}

                        <ScrollView className="mt-3" keyboardShouldPersistTaps="handled">
                            <BibleSearchResults
                                tokens={tokens}
                                face={face}
                                searching={searching}
                                showRecent={trimmed.length < 3}
                                results={results}
                                recentSearches={recentSearches}
                                onPickRecent={setQuery}
                                onOpenResult={(result) => {
                                    rememberSearch(trimmed);
                                    onOpen({ bookId: result.bookId, chapter: result.chapter, verse: result.verse });
                                }}
                            />
                        </ScrollView>
                    </Pressable>
                </Pressable>
            </KeyboardAvoidingView>
        </Modal>
    );
}
