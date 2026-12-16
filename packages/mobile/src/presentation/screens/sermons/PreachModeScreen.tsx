import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    BackHandler,
    Modal,
    Pressable,
    ScrollView,
    Text,
    TouchableOpacity,
    View,
    useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useKeepAwake } from 'expo-keep-awake';
import Animated, { useAnimatedReaction, useAnimatedRef, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { StatusBar } from 'expo-status-bar';
import type { CitationManifestEntry, ReadingBlock, UnitMetric } from '@dosfilos/domain';
import {
    RV1909_ATTRIBUTION,
    sermonAttributions,
    buildMovementBudgets,
    buildReadingBlocks,
    buildOutline,
    buildRehearsalReport,
    isSplittable,
    INK_WIDTH,
    fragmentBlock,
    defaultTargetMinutes,
    shiftEndAt,
    suggestedEndAt,
} from '@dosfilos/domain';

import { useSermon } from '@/presentation/hooks/useSermons';
import { usePreachHighlights } from '@/presentation/hooks/usePreachHighlights';
import { extractSectionsWithBody } from '@/core/utils/sermonSections';
import { READING_MODES, shownSeconds } from '@/core/theme/readingModes';
import { DELIVERY_LINE_HEIGHT, GAZE_LINE_RATIO, TYPE_SCALE } from '@/core/theme/typography';
import { useReaderSettingsStore } from '@/presentation/state/readerSettings.store';
import { PreachSectionBody, type PageBlock } from '@/presentation/components/preach/PreachSectionBody';
import { useDeliveryMeasure } from '@/presentation/hooks/useDeliveryMeasure';
import { useReadingAnchor } from '@/presentation/hooks/useReadingAnchor';
import { useScreenReader } from '@/presentation/hooks/useScreenReader';
import { MarkPopover } from '@/presentation/components/preach/MarkPopover';
import { PreachExitSheet } from '@/presentation/components/preach/PreachExitSheet';
import { FLIGHT_LINE_HEIGHT, PreachStatusBar } from '@/presentation/components/preach/PreachStatusBar';
import { InkLayer } from '@/presentation/components/preach/InkLayer';
import { InkToolbar } from '@/presentation/components/preach/InkToolbar';
import {
    BarDivider,
    barCaptioned,
    PreachBarButton,
    preachBarHeight,
    RehearsalBadge,
    ShowControlsHandle,
} from '@/presentation/components/preach/PreachBarButton';
import { PreachNotice, usePreachNotice } from '@/presentation/components/preach/PreachNotice';
import { useInkNotes, type InkSection } from '@/presentation/hooks/useInkNotes';
import { ContinuousSermon, type ContinuousSection } from '@/presentation/components/preach/ContinuousSermon';
import { PreachSettingsSheet } from '@/presentation/components/preach/PreachSettingsSheet';
import { BibleConsultSheet } from '@/presentation/components/bible/BibleConsultSheet';
import { PreachInstrumentPanel } from '@/presentation/components/preach/PreachInstrumentPanel';
import { usePagination } from '@/presentation/hooks/usePagination';
import { READING_SLUG, usePreachClock } from '@/presentation/hooks/usePreachClock';
import { usePreachBrightness } from '@/presentation/hooks/usePreachBrightness';
import { PreachReadingPage } from '@/presentation/components/preach/PreachReadingPage';
import { PreachOutline } from '@/presentation/components/preach/PreachOutline';
import { VersePopup } from '@/presentation/components/preach/VersePopup';
import { readingPassageFor, verseTextFor } from '@/data/repositories/bible/BibleVersionFactory';
import { rehearsalSessionId } from '@/data/offline/preachSession';
import { useConnectivityStore } from '@/presentation/state/connectivity.store';
import { useUIStore } from '@/presentation/state/ui.store';
import { createGestureGate, edgeTurnsPage, fingerTapAction, penPressAction, swipeDirection, tapZone } from './preachGestures';
import { createTapTargets, TapTargetsContext, type TapTarget } from '@/presentation/components/preach/preachTapTargets';
import { focusOnArrival, isDimmed, stepFocus } from './readingFocus';
import { AtrilTeclasView, bloquearOrientacion, puedeBloquearOrientacion } from '@/modules/atril-nativo/src';
import { accionDeTecla, dobleToqueCambiaGoma, movimientoDestino } from '@/presentation/components/preach/atrilTeclas';
import {
    anchoredStep,
    continuousFocusStep,
    isStopTouch,
    maxScroll,
    trackedPlace,
    type BlockBox,
    type ReadingAnchor,
} from './continuousReading';

/** En el documento continuo, el avance dentro del movimiento va en décimos (para el reloj). */
const CONTINUOUS_STEPS = 10;

/** Cuánto dura la marca de reanudación al pasar página (L-2). */
const RESUME_MARK_MS = 2500;

/**
 * El pasaje de una referencia tocada, versículo por versículo. Si no se
 * puede armar así, el texto de siempre en un solo bloque (número 0: sin
 * número a la vista).
 */
function versePassage(reference: string) {
    const passage = readingPassageFor([reference]);
    if (passage) return passage;
    const text = verseTextFor(reference);
    return text ? { title: reference, verses: [{ number: 0, text }] } : null;
}

interface PreachModeScreenProps {
    /** Id inyectado: lo usa la vista previa de dev, que no llega por ruta. */
    sermonId?: string;
    /** Movimiento inicial: la vista previa de dev abre en el que se revisa. */
    initialSectionIndex?: number;
    /** La vista previa de dev arranca el reloj sola: el simulador no se toca desde la terminal. */
    autoStartClock?: boolean;
}

export default function PreachModeScreen({
    sermonId,
    initialSectionIndex = 0,
    autoStartClock = false,
}: PreachModeScreenProps = {}) {
    const params = useLocalSearchParams<{ id: string; ensayo?: string }>();
    // «Ensayar» desde el detalle (lote «Preparar sin olvidos»): al salir, la
    // hoja ya propone guardarlo como ensayo, no como predicación.
    const rehearsing = params.ensayo === '1';
    const id = sermonId ?? params.id;
    const router = useRouter();
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();
    const { width, height: screenHeight } = useWindowDimensions();
    const { data: sermon, isLoading, refetch } = useSermon(id ?? '', { stable: true });

    const readingMode = useReaderSettingsStore((s) => s.readingMode);
    const setReadingMode = useReaderSettingsStore((s) => s.setReadingMode);
    const fontSize = useReaderSettingsStore((s) => s.deliveryFontSize);
    const setFontSize = useReaderSettingsStore((s) => s.setDeliveryFontSize);
    const deliveryFace = useReaderSettingsStore((s) => s.deliveryFace);
    const setDeliveryFace = useReaderSettingsStore((s) => s.setDeliveryFace);
    const hangingIndent = useReaderSettingsStore((s) => s.hangingIndent);
    const setHangingIndent = useReaderSettingsStore((s) => s.setHangingIndent);
    const senseLines = useReaderSettingsStore((s) => s.senseLines);
    const setSenseLines = useReaderSettingsStore((s) => s.setSenseLines);
    const gazeLine = useReaderSettingsStore((s) => s.gazeLine);
    const setGazeLine = useReaderSettingsStore((s) => s.setGazeLine);
    const statusBarMode = useReaderSettingsStore((s) => s.statusBarMode);
    const setStatusBarMode = useReaderSettingsStore((s) => s.setStatusBarMode);
    const panelMode = useReaderSettingsStore((s) => s.panelMode);
    const setPanelMode = useReaderSettingsStore((s) => s.setPanelMode);
    const panelRatio = useReaderSettingsStore((s) => s.panelRatio);
    const setPanelRatio = useReaderSettingsStore((s) => s.setPanelRatio);
    const budgetOverrides = useReaderSettingsStore((s) => s.budgetOverrides);
    const readingPageOn = useReaderSettingsStore((s) => s.readingPage);
    const setReadingPageOn = useReaderSettingsStore((s) => s.setReadingPage);
    const targetBySermon = useReaderSettingsStore((s) => s.targetMinutesBySermon);
    const setTargetMinutes = useReaderSettingsStore((s) => s.setTargetMinutes);
    const setBudgetOverride = useReaderSettingsStore((s) => s.setBudgetOverride);
    const tokens = READING_MODES[readingMode];
    const offline = useConnectivityStore((s) => s.offline);

    // El púlpito nunca se apaga a mitad de sermón. En modo atril es
    // incondicional por diseño; en el resto vale mientras dure la pantalla.
    useKeepAwake();

    const [sectionIndex, setSectionIndex] = useState(initialSectionIndex);
    /** Página dentro del movimiento. La unidad de avance bajo el pulgar (D7). */
    const [pageIndex, setPageIndex] = useState(0);
    const [chromeVisible, setChromeVisible] = useState(true);
    const [blackout, setBlackout] = useState(false);
    // Con la pantalla negra no se muestra ningún aviso (revisión de A2).
    useEffect(() => {
        useUIStore.getState().setQuiet(blackout);
        return () => useUIStore.getState().setQuiet(false);
    }, [blackout]);
    const [showSections, setShowSections] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const [showBible, setShowBible] = useState(false);
    const [citation, setCitation] = useState<{ ordinal: number; entry: CitationManifestEntry }[] | null>(
        null,
    );
    /** Cita de bloque abierta desde su marca al margen (P5). */
    const [apparatus, setApparatus] = useState<string | null>(null);
    /** Referencia bíblica tocada en el manuscrito: su versículo en capa (C7). */
    const [verseRef, setVerseRef] = useState<string | null>(null);
    /** La Biblia del atril abierta en una referencia tocada (C7). */
    const [bibleRefs, setBibleRefs] = useState<string[] | null>(null);
    /** En la página de Lectura, antes del primer movimiento (C7). */
    const [onReadingPage, setOnReadingPage] = useState(initialSectionIndex === 0);

    const [showExit, setShowExit] = useState(false);
    const scrollRef = useAnimatedRef<Animated.ScrollView>();
    /** Cuánto bajó el texto: la tinta del documento continuo vive en coordenadas del texto. */
    const scrollY = useSharedValue(0);
    /** Cuándo se movió el documento por última vez: un toque que lo frena no navega. */
    const lastScrollAt = useSharedValue(0);
    const onScroll = useAnimatedScrollHandler((e) => {
        scrollY.value = e.contentOffset.y;
        lastScrollAt.value = Date.now();
    });
    /** La mano mueve el documento: arrastrando, o por la inercia que dejó. */
    const byHand = useRef({ dragging: false, momentum: false });
    /** El toque en curso sólo frena el documento (no navega ni toca los controles). */
    const stopTouch = useRef(false);
    // Toques: un dedo pasa página, dos dedos dos veces apagan (A3).
    const [gate] = useState(createGestureGate);
    /** Citas, referencias y citas plegadas a la vista: el dedo las abre a través de la capa de tinta. */
    const [tapTargets] = useState(createTapTargets);
    const swipeStart = useRef<{ x: number; y: number } | null>(null);
    /**
     * Documento continuo: a qué movimiento ir apenas el documento esté medido
     * (-1, la Lectura). Lo fijan volver a una predicación guardada y pasar de
     * páginas a continuo; mientras espera, desplazar no cambia de movimiento.
     */
    const pendingJump = useRef<number | null>(initialSectionIndex > 0 ? initialSectionIndex : null);
    /**
     * Cada pedido de salto, contado: el efecto que lo cumple tiene que volver
     * a correr aunque el documento ya estuviera medido (la sesión guardada
     * llega tarde). Si no, el salto quedaba pendiente para siempre y
     * desplazar dejaba de cambiar de movimiento.
     */
    const [jumpRequest, setJumpRequest] = useState(0);
    const requestJump = (to: number) => {
        pendingJump.current = to;
        setJumpRequest((n) => n + 1);
    };



    const sections = sermon?.content ? extractSectionsWithBody(sermon.content) : [];
    // El pasaje para la página de Lectura: el primero que la Biblia local lee.
    // No corre en cada tic: el React Compiler (app.json) memoiza por sus
    // entradas, y el atril compila sin rendirse (lo vigila el lint).
    const passage = readingPageOn ? readingPassageFor(sermon?.bibleReferences ?? []) : null;
    const showReading = onReadingPage && passage !== null;
    const section = sections[sectionIndex];
    const manifest = sermon?.citationManifest;
    // Las del sermón (con el aviso de la RVR1960 de sus citas) y, si hay
    // pasaje, la de la RV1909 que leen la página de Lectura y las ventanas
    // de versículos de la tablet.
    const tieneLectura = (sermon?.bibleReferences ?? []).some((r) => r.trim().length > 0);
    const attributions = [
        ...sermonAttributions({ citationManifest: manifest, bibleReferences: sermon?.bibleReferences }),
        ...(tieneLectura ? [RV1909_ATTRIBUTION] : []),
    ];

    // Duración: la que el pastor fijó para ESTE sermón, o la del texto.
    const targetMinutes =
        (id ? targetBySermon[id] : undefined) ?? defaultTargetMinutes(sermon?.content ?? '');

    /**
     * Cambiar de movimiento carga lo corrido al que se dejaba. Se hace al
     * NAVEGAR, no en un efecto que mira el índice: el tiempo es de lo que se
     * leyó de verdad, no de lo que el reloj dice que tocaría.
     */
    const enterSection = (index: number, page: number) => {
        setSectionIndex(index);
        setPageIndex(page);
        const slug = sections[index]?.slug;
        if (slug) preachClock.moveTo(slug);
    };



    const blocks = section ? buildReadingBlocks(section.body) : [];
    // Documento continuo (fase «Atril continuo»): el sermón entero se desplaza.
    const continuousOn = useReaderSettingsStore((s) => s.continuousReading);
    const setContinuousOn = useReaderSettingsStore((s) => s.setContinuousReading);
    // Bosquejo (C7): el mismo movimiento, derivado del manuscrito. Una página
    // por movimiento; las marcas y la tinta, ancladas al manuscrito, no van.
    const outlineOn = useReaderSettingsStore((s) => s.outlineView);
    const setOutlineView = useReaderSettingsStore((s) => s.setOutlineView);
    const outline = outlineOn && section ? buildOutline(section.body) : [];
    // Cada movimiento con sus bloques, y dónde empieza el primero en el sermón
    // entero: el foco recorre el documento de corrido.
    const continuousSections: ContinuousSection[] = [];
    if (continuousOn) {
        let firstBlock = 0;
        for (const sec of sections) {
            const secBlocks = buildReadingBlocks(sec.body);
            continuousSections.push({
                section: sec,
                blocks: secBlocks,
                outline: outlineOn ? buildOutline(sec.body) : undefined,
                firstBlock,
            });
            firstBlock += secBlocks.length;
        }
    }
    const allBlocks = continuousSections.flatMap((c) => c.blocks.map((block) => ({ slug: c.section.slug, block })));
    const allKinds = allBlocks.map((b) => b.block.kind);
    const readingFocus = useReaderSettingsStore((s) => s.readingFocus);
    const collapseQuotes = useReaderSettingsStore((s) => s.collapseQuotes);
    const setCollapseQuotes = useReaderSettingsStore((s) => s.setCollapseQuotes);
    const pencilOnly = useReaderSettingsStore((s) => s.pencilOnly);
    const setPencilOnly = useReaderSettingsStore((s) => s.setPencilOnly);
    const lockOrientation = useReaderSettingsStore((s) => s.lockOrientation);
    const setLockOrientation = useReaderSettingsStore((s) => s.setLockOrientation);
    const setReadingFocus = useReaderSettingsStore((s) => s.setReadingFocus);
    const [focus, setFocus] = useState<{ index: number | null; arrival: 1 | -1 }>({ index: null, arrival: 1 });
    const [resumeMark, setResumeMark] = useState<string | null>(null);
    const inkVisible = useReaderSettingsStore((s) => s.inkVisible);
    const setInkVisible = useReaderSettingsStore((s) => s.setInkVisible);
    const preachBrightness = useReaderSettingsStore((s) => s.preachBrightness);
    const setPreachBrightness = useReaderSettingsStore((s) => s.setPreachBrightness);
    usePreachBrightness(preachBrightness);

    // La caja de medida abarca TODO lo que se lee — título, título de
    // movimiento, cuerpo y atribuciones. Cuando sólo la usaba el cuerpo, los
    // títulos quedaban pegados al borde y el bloque se veía desalineado.
    const { measure, probe } = useDeliveryMeasure(fontSize);

    /** Dónde empieza cada movimiento dentro del documento continuo (medido). */
    const [sectionTops, setSectionTops] = useState<number[]>([]);
    /** Dónde empieza el documento continuo dentro de la caja de lectura. */
    const [continuousTop, setContinuousTop] = useState(0);
    /** El alto de la franja de controles del documento continuo (ver `bandKey`). */
    const [band, setBand] = useState<{ key: string; height: number }>({ key: '', height: 0 });

    // Capa de tinta: anclada al texto, no a la pantalla. Ver InkNote en domain.
    // En continuo la firma NO lleva el movimiento: cambiar de movimiento
    // desplazando no mueve nada, y vaciar las posiciones borraba la tinta.
    // Lleva, en cambio, lo que mueve el documento en la pantalla: los
    // controles, y dónde empieza cada movimiento (un movimiento que crece
    // empuja a los de abajo, y sus párrafos no avisan: no se movieron dentro
    // de su movimiento).
    const inkLayoutKey = continuousOn
        ? `c|${fontSize}|${senseLines}|${hangingIndent}|${deliveryFace}|${panelMode}|${statusBarMode}|${panelRatio}|${width}x${screenHeight}|${collapseQuotes}|${band.height}|${continuousTop}|${sectionTops.map(Math.round).join(',')}`
        : `${sectionIndex}|${pageIndex}|${fontSize}|${senseLines}|${hangingIndent}|${deliveryFace}|${panelMode}|${statusBarMode}|${panelRatio}|${width}x${screenHeight}|${collapseQuotes}`;
    const inkSections: InkSection[] = continuousOn
        ? continuousSections.map((c) => ({
              section: c.section,
              sentenceStarts: c.blocks.flatMap((b) => b.units.map((u) => u.sourceStart)),
          }))
        : section
          ? [{ section, sentenceStarts: blocks.flatMap((b) => b.units.map((u) => u.sourceStart)) }]
          : [];
    const ink = useInkNotes(
        id ?? '',
        inkSections,
        inkLayoutKey,
        // El historial es del movimiento en páginas; del sermón, en continuo.
        continuousOn ? '§continuo' : (section?.slug ?? ''),
        sections,
    );

    // El presupuesto de tiempo por movimiento alimenta el riel (D2). Por
    // defecto se reparte proporcional a las palabras; lo que el pastor fija a
    // mano se respeta y el resto se reacomoda, así que ajustar uno no
    // descuadra el total. F3 lo reemplazará con tiempos reales del ensayo.
    // El reloj y su sesión (A4, C7), en su hook (C6). Los presupuestos por
    // movimiento alimentan el riel (D2): proporcionales a las palabras, con lo
    // que el pastor fijó a mano respetado; dependen de la duración, que con
    // hora de término sale del propio reloj.
    const preachClock = usePreachClock({
        // El ensayo guarda su sesión aparte (rehearsalSessionId).
        sermonId: id && rehearsing ? rehearsalSessionId(id) : id,
        sectionSlugs: sections.map((sec) => sec.slug),
        // En la Lectura el tiempo es de la Lectura: antes se cargaba a la
        // introducción y su aviso de pasado sonaba antes de tiempo.
        sectionSlug: showReading ? READING_SLUG : (section?.slug ?? null),
        pageIndex,
        targetMinutes,
        haptics: readingMode !== 'eink',
        autoStart: autoStartClock,
        budgetsFor: (targetSeconds) =>
            buildMovementBudgets(
                sections.map((sec) => ({ slug: sec.slug, title: sec.title || t('preach:opening'), body: sec.body })),
                targetSeconds,
                Object.fromEntries(
                    sections
                        .map((sec) => [sec.slug, budgetOverrides[`${id}|${sec.slug}`]] as const)
                        .filter(([, value]) => typeof value === 'number'),
                ),
            ),
        onRestore: ({ sectionIndex: at, pageIndex: page, onReading }) => {
            setOnReadingPage(onReading);
            setSectionIndex(at);
            setPageIndex(page);
            // En continuo se vuelve DESPLAZANDO, cuando el documento ya se midió.
            requestJump(onReading ? -1 : at);
        },
    });
    const { budgets, elapsed, running, sectionSpent, targetSeconds } = preachClock;

    // Predicando, los toques se cuidan (lote «Domingo seguro»). Con VoiceOver
    // no: su toque cae al centro de la palabra y no sabe de tercios.
    const screenReader = useScreenReader();
    const liveTouch = running && !screenReader;
    // Avisos que se ven (lote «Domingo seguro»): el iPad no vibra.
    const { notice, show: showNotice } = usePreachNotice();
    const lastCueAt = preachClock.lastCue?.at;
    useEffect(() => {
        const cue = preachClock.lastCue;
        if (cue) showNotice(t(cue.notice.key), cue.notice.tone);
        // Solo cuando llega un aviso nuevo.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lastCueAt]);
    // El lápiz con candado: predicando, un toque solo explica cómo prenderlo.
    const pressPen = (long: boolean) => {
        if (penPressAction(ink.penActive, running, long) === 'hint') {
            showNotice(t('preach:pen_locked'), 'hint');
            return;
        }
        ink.setPenActive(!ink.penActive);
    };

    // P7 — el tercio inferior no se llena de prosa: leerlo obliga a bajar el
    // mentón y la cara sale de la congregación. Ahí va el tablero.
    // La línea de vuelo ocupa dos renglones bajo la barra: si no se descuenta,
    // la última línea de cada página queda debajo del borde.
    const statusBarHeight =
        chromeVisible && budgets.length > 0 && statusBarMode !== 'off'
            ? statusBarMode === 'full'
                ? FLIGHT_LINE_HEIGHT.full
                : FLIGHT_LINE_HEIGHT.slim
            : 0;
    // Con ancho de iPad, cada botón lleva su nombre y la barra crece (2026-12-07).
    const captioned = barCaptioned(width, screenHeight);
    const barHeight = preachBarHeight(captioned);
    /** El nombre bajo el ícono, sólo si la barra lo lleva. */
    const cap = (key: string) => (captioned ? t(key) : undefined);
    const chromeTop = (chromeVisible ? insets.top + barHeight : insets.top + 16) + statusBarHeight;
    // La paginación usa SIEMPRE el alto con los controles a la vista. Si no,
    // tocar el centro para mostrarlos o esconderlos repaginaba: el texto
    // saltaba de página con cada toque y la tinta quedaba sobre otra oración
    // (revisión adversarial de «Atril: tinta y lectura»). Sin controles,
    // sobra un poco de aire abajo; es el precio de que la página no se mueva.
    const layoutStatusBar = budgets.length > 0 && statusBarMode !== 'off' ? (statusBarMode === 'full' ? FLIGHT_LINE_HEIGHT.full : FLIGHT_LINE_HEIGHT.slim) : 0;
    const readableHeight = screenHeight - (insets.top + barHeight + layoutStatusBar) - insets.bottom;
    // El tablero ya no es un tercio fijo: el reloj y el riel entran en poco
    // más de cien puntos, y lo que sobraba se lo estaba comiendo al texto.
    const panelHeight =
        panelMode === 'off'
            ? 0
            : panelMode === 'minimal'
              ? // Sólo el riel: no hace falta más que su alto y un poco de aire.
                44
              : Math.max(96, Math.round(readableHeight * panelRatio));
    // Lo que queda para el texto: el alto visible menos el respiro de arriba
    // (16) y el asomo de la página siguiente (0,6 de margen + 2 renglones de
    // 1,4). Antes se reservaban 2 cuerpos y el asomo ocupa ~3,4: la última
    // línea de cada página quedaba bajo el borde (A7).
    const PEEK_LINES = 2;
    const peekHeight = fontSize * 0.6 + PEEK_LINES * fontSize * 1.4;
    const pageHeight = readableHeight - panelHeight - 16 - peekHeight;

    const renderBlockForMeasure = (
        block: ReadingBlock,
        _index: number,
        onUnitMetrics: (metrics: UnitMetric[]) => void,
    ) => (
        // La copia invisible que mide las páginas no abre nada: sin esto, un
        // toque mientras se mide abría una cita de otro lugar del movimiento.
        <TapTargetsContext.Provider value={null}>
        <PreachSectionBody
            blocks={[block]}
            onUnitMetrics={onUnitMetrics}
            collapseQuotes={collapseQuotes}
            highlights={[]}
            fontSize={fontSize}
            tokens={tokens}
            senseLines={senseLines}
            face={deliveryFace}
            hangingIndent={hangingIndent}
            selection={null}
            onSelectionChange={() => undefined}
            onSelectionEnd={() => undefined}
            onTapAt={() => undefined}
            onPressCitation={() => undefined}
            onPressApparatus={() => undefined}
        />
        </TapTargetsContext.Provider>
    );

    // Lo que va arriba de la primera página del movimiento. Se mide para
    // descontarlo de esa página (A7). En continuo encabeza cada movimiento.
    const headerFor = (index: number) => {
        const sec = sections[index];
        return (index === 0 && sermon?.title) || sec?.title ? (
            <View>
                {index === 0 && sermon?.title ? (
                    <Text
                        style={{
                            color: tokens.textPrimary,
                            fontSize: Math.min(fontSize * 1.4, 46),
                            marginBottom: fontSize * 0.8,
                        }}
                        className="font-lexend-bold leading-tight"
                    >
                        {sermon.title}
                    </Text>
                ) : null}
                {sec?.title ? (
                    // Ubica, no compite: 0.6× en versalitas y color
                    // secundario. A 1.15× le disputaba la pantalla al
                    // título del sermón.
                    <Text
                        style={{
                            color: tokens.textSecondary,
                            fontSize: fontSize * TYPE_SCALE.movementTitle,
                            marginBottom: fontSize * 0.5,
                        }}
                        className="font-lexend-semibold uppercase tracking-widest"
                    >
                        {sec.title}
                    </Text>
                ) : null}
            </View>
        ) : null;
    };
    const pageHeader = headerFor(sectionIndex);

    const { pages, measuring, probe: pageProbe } = usePagination({
        // En continuo no hay páginas: no se mide nada para paginar.
        header: continuousOn ? undefined : (pageHeader ?? undefined),
        blocks: continuousOn ? [] : blocks,
        availableHeight: pageHeight,
        renderBlock: renderBlockForMeasure,
        // La familia entra en la clave: distintas fuentes dan distinta altura
        // de línea, y paginar con las alturas de otra fuente corta mal.
        layoutKey: `${section?.slug ?? ''}|${fontSize}|${senseLines}|${deliveryFace}|${hangingIndent}|${measure ?? 0}|${collapseQuotes}`,
        // Una cita plegada mide un renglón: ni se parte ni se esperan sus métricas.
        canSplit: (b) => isSplittable(b) && !(collapseQuotes && b.kind === 'quote'),
    });

    // En continuo, el «número de página» es cuánto del movimiento se leyó, en
    // décimos: alimenta al reloj (¿voy bien de tiempo?) y no se muestra.
    const pageCount = continuousOn ? CONTINUOUS_STEPS : outlineOn ? 1 : Math.max(1, pages.length);
    const safePageIndex = Math.min(pageIndex, pageCount - 1);
    // Con la paginación por oración (L-1) una página lleva fragmentos: un
    // bloque entero o un tramo de sus oraciones.
    const pageBlocks: PageBlock[] =
        pages.length && !outlineOn
            ? (pages[safePageIndex] ?? []).map((f) => fragmentBlock(blocks[f.block]!, f))
            : blocks;

    // El lugar de lectura sobrevive a rotar y a cambiar la letra (lote
    // «Domingo seguro»): se vuelve a la página que contiene el mismo texto.
    useReadingAnchor({
        paged: !continuousOn && !outlineOn && !showReading,
        ready: !measuring,
        layoutKey: `${fontSize}|${senseLines}|${deliveryFace}|${hangingIndent}|${measure ?? 0}|${collapseQuotes}|${Math.round(pageHeight)}`,
        slug: section?.slug ?? null,
        pages,
        blocks,
        pageIndex,
        safePageIndex,
        setPageIndex,
        // El foco de lectura era de la página anterior.
        onJump: () => setFocus({ index: null, arrival: 1 }),
    });

    // Foco de lectura (L-3).
    const focusOn = readingFocus && !outlineOn;
    const pageKinds = pageBlocks.map((b) => b.kind);
    const effectiveFocus = !focusOn
        ? null
        : focus.index !== null && focus.index < pageBlocks.length
          ? focus.index
          : focusOnArrival(pageKinds, focus.arrival);

    // Texto de la página siguiente para el asomo. Sale del primer fragmento
    // que viene: alcanza para saber si la idea sigue o si acá cerró.
    const nextFragment = !outlineOn ? pages[safePageIndex + 1]?.[0] : undefined;
    const nextPeek = nextFragment ? fragmentBlock(blocks[nextFragment.block]!, nextFragment).text : null;

    // El resaltado por tap largo vive en su propio hook: la pantalla ya
    // carga timer, modos de luz, navegación por secciones y citas.
    // El pulso se apaga solo en e-ink: los lectores BOOX no tienen motor
    // háptico. Atril apaga animaciones pero conserva el pulso.
    const highlighting = usePreachHighlights(
        id ?? '',
        continuousOn ? sections : section ? [section] : [],
        readingMode !== 'eink',
        sections,
    );


    // ——— Documento continuo (fase «Atril continuo») ———
    /** Alto visible de la caja que se desplaza y dónde está en la ventana. */
    const viewport = useRef({ height: 0, windowY: 0 });
    const contentHeight = useRef(0);
    const [contentSize, setContentSize] = useState(0);
    const viewportHeightSV = useSharedValue(0);
    const contentHeightSV = useSharedValue(0);
    const topsSV = useSharedValue<number[]>([]);
    const [continuousFocus, setContinuousFocus] = useState<number | null>(null);
    /** Marca de reanudación (L-2) del documento continuo: dónde sigue lo nuevo. */
    const [scrollMark, setScrollMark] = useState<number | null>(null);
    const lineHeight = fontSize * DELIVERY_LINE_HEIGHT;
    /** Lo que queda a la vista al bajar una pantalla: dos renglones. */
    const overlap = 2 * lineHeight;
    /**
     * En continuo los controles de arriba van ENCIMA del documento, no antes:
     * mostrarlos u ocultarlos no mueve el texto (antes subía o bajaba unos 60
     * puntos y el que leía perdía la línea, lo vio el fundador). Su alto, el
     * último medido con los controles a la vista.
     */
    /**
     * Una medida por configuración: volver a medir al mostrar los controles
     * podía dar otro alto (un margen de pantalla pasajero al volver la barra
     * del sistema) y mover el texto, que es justo lo que esto evita
     * (revisión adversarial). Se mide de nuevo sólo si cambia algo real.
     */
    const bandKey = `${statusBarMode}|${budgets.length > 0}|${insets.top}|${width}`;
    const chromeBand = band.height;
    /** Lo que tapan los controles arriba del documento continuo. */
    const overlayTop = continuousOn && chromeVisible ? chromeBand : 0;
    const overlayTopSV = useSharedValue(0);
    useEffect(() => {
        overlayTopSV.set(overlayTop);
    }, [overlayTop, overlayTopSV]);
    // El respiro de arriba del contenido: el mismo que usa la caja que se
    // desplaza. En continuo no cambia con los controles (van encima).
    const scrollContentTop = continuousOn ? chromeBand + 16 : chromeVisible ? 16 : insets.top + 24;
    /** Dónde empieza cada bloque dentro de su movimiento (documento continuo). */
    const blockTops = useRef(new Map<string, number>());
    /** Comienzo de cada movimiento en el documento (coordenadas del contenido). */
    // Uno por movimiento, sin huecos: un `onLayout` que llega en otra tanda
    // dejaba el arreglo con agujeros que `every` no ve.
    const docTops = Array.from({ length: sections.length }, (_, i) => sectionTops[i]).map((top) =>
        top === undefined ? Number.NaN : scrollContentTop + continuousTop + top,
    );
    const docTopsKey = docTops.join(',');
    const topsReady =
        continuousOn && sections.length > 0 && docTops.length === sections.length && docTops.every((top) => Number.isFinite(top));
    useEffect(() => {
        topsSV.set(topsReady ? docTops : []);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [topsReady, docTopsKey]);

    /**
     * El destino del último desplazamiento animado, mientras dura: dos toques
     * rápidos suman desde ahí y no desde la mitad de la animación (que daba
     * pantalla y media).
     */
    const lastTarget = useRef<{ y: number; at: number } | null>(null);
    const scrollToY = (y: number, animated: boolean = tokens.animations) => {
        const max = maxScroll(contentHeight.current, viewport.current.height);
        const target = Math.min(max, Math.max(0, y));
        lastTarget.current = animated ? { y: target, at: Date.now() } : null;
        scrollRef.current?.scrollTo({ y: target, animated });
        return target;
    };
    /**
     * Con la tinta activa, la capa desplaza el documento ella misma. Eso no
     * pasa por el arrastre de la lista, así que suelta el foco acá: si no, el
     * próximo toque volvía a la idea que ya quedó arriba (revisión adversarial).
     */
    const scrollInkTo = (y: number) => {
        setContinuousFocus(null);
        return scrollToY(y, false);
    };

    /** Dónde empieza y termina cada bloque en el documento; `null` si no se midió. */
    const blockBoxes = (): BlockBox[] =>
        allBlocks.map(({ slug, block }) => {
            const first = block.units[0];
            const last = block.units[block.units.length - 1];
            const a = first ? ink.rectFor(slug, first.sourceStart) : null;
            const b = last ? ink.rectFor(slug, last.sourceStart) : null;
            if (!a || !b) return null;
            return { top: a.y - viewport.current.windowY, bottom: b.y + b.height - viewport.current.windowY };
        });

    /**
     * Desplazando se cambia de movimiento: el que cruza la línea de lectura
     * (un tercio de la pantalla) es el que se está leyendo. El reloj carga el
     * tiempo a ése, y el riel lo marca.
     */
    const track = (index: number, progressStep: number) => {
        if (!continuousOn || pendingJump.current !== null) return;
        // El reloj se mueve SIEMPRE con el documento, no según lo que la
        // pantalla cree: al bajar de la Lectura a la introducción, el índice
        // ya era 0 y la introducción se cargaba a la Lectura (revisión
        // adversarial). Mover al mismo movimiento no hace nada.
        if (index < 0 && passage) {
            preachClock.moveTo(READING_SLUG);
            if (!onReadingPage) setOnReadingPage(true);
            return;
        }
        const at = Math.max(0, index);
        const slug = sections[at]?.slug;
        if (slug) preachClock.moveTo(slug);
        if (onReadingPage) setOnReadingPage(false);
        if (at !== sectionIndex) setSectionIndex(at);
        if (progressStep !== pageIndex) setPageIndex(progressStep);
    };
    useAnimatedReaction(
        () => {
            if (!continuousOn) return null;
            // Lo que tapan los controles no se está leyendo.
            const hidden = overlayTopSV.value;
            return trackedPlace(
                topsSV.value,
                scrollY.value + hidden,
                viewportHeightSV.value - hidden,
                contentHeightSV.value,
                CONTINUOUS_STEPS,
            );
        },
        (now, before) => {
            if (!now || (before && now.at === before.at && now.step === before.step)) return;
            scheduleOnRN(track, now.at, now.step);
        },
    );

    // Pasar de páginas a continuo sigue en el mismo movimiento; volver a
    // páginas, también (desde su primera página).
    const changeContinuous = (on: boolean) => {
        if (on === continuousOn) return;
        setContinuousFocus(null);
        // Las posiciones de la vez anterior pueden ser de otro tamaño de letra:
        // se vuelven a medir antes de saltar.
        setSectionTops([]);
        if (on) {
            requestJump(onReadingPage ? -1 : sectionIndex);
        } else {
            setPageIndex(0);
            scrollRef.current?.scrollTo({ y: 0, animated: false });
        }
        setContinuousOn(on);
    };

    // El salto pendiente, cuando el documento ya está medido.
    useEffect(() => {
        if (!topsReady || contentSize <= 0 || pendingJump.current === null) return;
        const target = pendingJump.current < 0 ? 0 : (docTops[pendingJump.current] ?? 0) - overlayTop;
        const frame = requestAnimationFrame(() => {
            scrollToY(target, false);
            pendingJump.current = null;
        });
        return () => cancelAnimationFrame(frame);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [topsReady, docTopsKey, contentSize, jumpRequest]);

    /**
     * Un toque en el costado, en continuo: casi una pantalla, o con el foco
     * encendido, la idea siguiente (desplazando sólo si no entra).
     */
    /**
     * Los comienzos del documento donde puede quedar arriba una pantalla:
     * títulos y subtítulos, párrafos y viñetas, y oraciones.
     */
    const readingAnchors = (): ReadingAnchor[] => {
        const anchors: ReadingAnchor[] = [];
        continuousSections.forEach((c, si) => {
            const base = docTops[si];
            if (base === undefined || !Number.isFinite(base)) return;
            // El título del movimiento, donde empieza su texto (sin el aire de
            // arriba). Sin título, vale como comienzo de párrafo.
            const titled = (si === 0 && !!sermon?.title) || !!c.section.title;
            const air = si === 0 && !passage ? 0 : fontSize * 1.2;
            anchors.push({ y: base + air, rank: titled ? 0 : 1 });
            // En bosquejo, los bloques medidos son los del manuscrito: no valen.
            if (outlineOn) return;
            c.blocks.forEach((block, bi) => {
                const top = blockTops.current.get(`${c.section.slug}|${bi}`);
                if (top !== undefined) anchors.push({ y: base + top, rank: block.kind === 'subheading' ? 0 : 1 });
                block.units.slice(1).forEach((unit) => {
                    const rect = ink.rectFor(c.section.slug, unit.sourceStart);
                    if (rect) anchors.push({ y: rect.y - viewport.current.windowY, rank: 2 });
                });
            });
        });
        return anchors;
    };

    const stepContinuous = (towards: 1 | -1) => {
        const recent = lastTarget.current && Date.now() - lastTarget.current.at < 500 ? lastTarget.current.y : null;
        // Lo que se ve, sin la franja que tapan los controles.
        const hidden = overlayTop;
        const view = {
            scroll: (recent ?? scrollY.value) + hidden,
            height: viewport.current.height - hidden,
            contentHeight: contentHeight.current,
        };
        if (focusOn) {
            const next = continuousFocusStep(allKinds, blockBoxes(), continuousFocus, towards, view, lineHeight, overlap);
            setContinuousFocus(next.focus);
            if (next.scrollTo !== null) scrollToY(next.scrollTo - hidden);
            return;
        }
        // La pantalla nueva empieza en un comienzo (título, párrafo, oración).
        const target = anchoredStep(view.scroll, view.height, view.contentHeight, overlap, towards, readingAnchors(), lineHeight * 0.4);
        const moved = target - view.scroll;
        if (Math.abs(moved) < 1) return;
        scrollToY(target - hidden);
        // Marca de reanudación (L-2): donde empieza lo que no se veía.
        if (towards > 0 && moved < view.height) {
            const mark = hidden + view.height - moved;
            setScrollMark(mark);
            setTimeout(() => setScrollMark((current) => (current === mark ? null : current)), RESUME_MARK_MS);
        }
    };

    const goTo = (index: number) => {
        if (index < 0 || index >= sections.length) return;
        enterSection(index, 0);
        if (continuousOn) {
            setContinuousFocus(null);
            const top = docTops[index];
            // Sin animar: animando, el documento pasaba por los movimientos
            // de en medio y el reloj les cargaba unos milisegundos a cada uno.
            if (top !== undefined && Number.isFinite(top)) scrollToY(top - overlayTop, false);
            return;
        }
        scrollRef.current?.scrollTo({ y: 0, animated: tokens.animations });
    };

    /**
     * El avance es POR PÁGINA, no por movimiento. Al llegar al borde salta al
     * movimiento vecino: para el predicador el sermón es continuo, la división
     * en movimientos sirve para ubicarse, no para tener que navegarla.
     */
    /**
     * El reloj arranca solo con el PRIMER toque, de cualquier tipo: antes, si
     * el pastor no tocaba play, la predicación no se registraba (A4). Era con
     * el primer avance, y entonces la primera página no contaba nunca: el
     * informe decía «introducción 0:00» (revisión adversarial de A4).
     */
    const ensureClockStarted = preachClock.ensureStarted;

    const step = (delta: number) => {
        ensureClockStarted();
        const towards: 1 | -1 = delta > 0 ? 1 : -1;
        if (continuousOn) {
            stepContinuous(towards);
            return;
        }
        // Foco de lectura (L-3): avanzar recorre las ideas de la página antes
        // de pasarla.
        if (focusOn && !showReading) {
            const moved = stepFocus(pageKinds, effectiveFocus, towards);
            if (moved.turn === 0) {
                setFocus({ index: moved.focus, arrival: towards });
                return;
            }
        }
        // Al pasar de página, el foco cae arriba (avanzando) o abajo (volviendo).
        setFocus({ index: null, arrival: towards });
        // Desde la Lectura, adelante entra al primer movimiento.
        if (showReading) {
            if (delta > 0) {
                setOnReadingPage(false);
                enterSection(0, 0);
            }
            return;
        }
        // Desde la primera página del sermón, atrás vuelve a la Lectura.
        if (delta < 0 && passage && sectionIndex === 0 && safePageIndex === 0) {
            setOnReadingPage(true);
            preachClock.moveTo(READING_SLUG);
            return;
        }
        const next = safePageIndex + delta;
        if (next >= 0 && next < pageCount) {
            setPageIndex(next);
            // Marca de reanudación (L-2): la primera línea de la página nueva
            // es la que se veía en el asomo. Un instante, para que el ojo que
            // vuelve del público sepa dónde seguir.
            if (delta > 0) {
                const mark = `${sectionIndex}|${next}`;
                setResumeMark(mark);
                setTimeout(() => setResumeMark((current) => (current === mark ? null : current)), RESUME_MARK_MS);
            }
            scrollRef.current?.scrollTo({ y: 0, animated: tokens.animations });
            return;
        }
        if (delta > 0 && sectionIndex < sections.length - 1) {
            goTo(sectionIndex + 1);
        } else if (delta < 0 && sectionIndex > 0) {
            // Al retroceder de movimiento se entra por su ÚLTIMA página, que
            // es donde estabas leyendo cuando avanzaste.
            enterSection(sectionIndex - 1, Number.MAX_SAFE_INTEGER);
            scrollRef.current?.scrollTo({ y: 0, animated: tokens.animations });
        }
    };

    // Zonas de tap: ⅓ izquierda retrocede, ⅓ derecha avanza, centro
    // muestra/oculta controles. La pantalla negra es de DOS dedos (ver
    // preachGestures): un dedo nunca apaga, por rápido que toque.
    // `x` es SIEMPRE absoluto de pantalla (pageX): el cuerpo del sermón
    // reenvía sus taps desde adentro y su locationX sería relativo.
    const handleTap = (x: number) => {
        // El dedo que frena el documento no navega ni toca los controles.
        if (stopTouch.current) {
            stopTouch.current = false;
            swipeStart.current = null;
            return;
        }
        if (!gate.acceptsTap(Date.now())) return;
        ensureClockStarted();
        // ¿Deslizó? Se decide al soltar, contra el punto donde bajó el dedo.
        const swipe = swipeDirection(swipeStart.current?.x ?? null, x);
        swipeStart.current = null;
        if (swipe !== 0) {
            step(swipe);
            return;
        }
        const zone = tapZone(x, width);
        if (zone === 'back') step(-1);
        else if (zone === 'forward') step(1);
        else setChromeVisible((v) => !v);
    };

    /**
     * Con «sólo Apple Pencil» el dedo toca la capa de tinta: su toque o su
     * deslizamiento hace lo mismo que sobre el texto (T-9). La capa tapa el
     * texto, así que se pregunta qué hay bajo el dedo: una cita, una
     * referencia o una cita plegada se abren como si se tocaran.
     */
    const handleFingerOnInk = (startX: number, endX: number, tapAt: { x: number; y: number } | null) => {
        ensureClockStarted();
        const swipe = swipeDirection(startX, endX);
        if (swipe !== 0) {
            step(swipe);
            return;
        }
        // Predicando, el costado pasa página sin mirar qué hay debajo.
        if (!tapAt || edgeTurnsPage(endX, width, liveTouch)) {
            fingerTapOnInk(null, endX);
            return;
        }
        void tapTargets
            .find(tapAt.x, tapAt.y)
            .catch(() => null)
            .then((under) => fingerTapOnInk(under, endX));
    };

    const fingerTapOnInk = (under: TapTarget | null, endX: number) => {
        const action = fingerTapAction(under?.kind ?? null, endX, width, liveTouch);
        if (action === 'citation' && under?.kind === 'citation') return openCitation(under.ordinals);
        if (action === 'reference' && under?.kind === 'reference') return setVerseRef(under.reference);
        if (action === 'apparatus' && under?.kind === 'apparatus') return setApparatus(under.text);
        const zone = tapZone(endX, width);
        if (zone === 'back') step(-1);
        else if (zone === 'forward') step(1);
        else setChromeVisible((v) => !v);
    };

    /**
     * Pantalla fija (lote 6): en el atril no gira aunque se mueva el iPad. Al
     * salir vuelve a girar. iPadOS puede no respetarlo (en ventana o en
     * pantalla dividida): entonces el atril sigue conservando el párrafo al rotar.
     */
    useEffect(() => {
        if (!lockOrientation || !puedeBloquearOrientacion) return;
        void bloquearOrientacion(true).catch(() => false);
        return () => {
            void bloquearOrientacion(false).catch(() => false);
        };
    }, [lockOrientation]);

    /** Con una capa abierta, el pedal no pasa la página que está debajo. */
    const overlayOpen =
        showSections ||
        showSettings ||
        showBible ||
        citation !== null ||
        apparatus !== null ||
        verseRef !== null ||
        bibleRefs !== null ||
        showExit ||
        highlighting.popoverOpen;

    /** Pedal, pasador o teclado (lote 6): lo mismo que tocar los costados. */
    const handleKey = (codigo: number, mayus: boolean, otroModificador: boolean) => {
        const action = accionDeTecla(codigo, mayus, otroModificador);
        if (!action) return;
        // Con la pantalla negra, la tecla sólo la retira: no pasa la página a ciegas.
        if (blackout) {
            setBlackout(false);
            return;
        }
        if (action === 'pagina-siguiente') return step(1);
        if (action === 'pagina-anterior') return step(-1);
        ensureClockStarted();
        const target = movimientoDestino(
            sectionIndex,
            sections.length,
            showReading,
            passage !== null,
            action === 'movimiento-siguiente' ? 1 : -1,
        );
        if (target === null) return;
        setFocus({ index: null, arrival: 1 });
        if (target === 'lectura') {
            setOnReadingPage(true);
            preachClock.moveTo(READING_SLUG);
            // En continuo la Lectura está arriba del documento: hay que ir
            // hasta allá, o el reloj le carga el tiempo con el texto en otro
            // lado (revisión adversarial).
            if (continuousOn) scrollToY(0);
            return;
        }
        if (showReading) setOnReadingPage(false);
        goTo(target);
    };

    /** Doble toque del Apple Pencil: alterna lápiz y goma, como en las apps de notas. */
    const handlePencilDoubleTap = (accion: string) => {
        if (ink.penActive && dobleToqueCambiaGoma(accion)) ink.setEraser(!ink.eraser);
    };

    // Salir pasa por la hoja de salida si hubo predicación: ahí se registra.
    const requestExit = () => {
        if (elapsed > 60) {
            setShowExit(true);
            return;
        }
        preachClock.finish();
        router.back();
    };

    // «Atrás» de Android: antes salía del atril sin la hoja de salida y se
    // perdían el informe y el registro (A3). Las capas abiertas (Modal) se
    // cierran solas con su onRequestClose antes de llegar acá.
    useEffect(() => {
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            if (blackout) setBlackout(false);
            else if (!showExit) requestExit();
            return true;
        });
        return () => sub.remove();
    });

    const openCitation = (ordinals: number[]) => {
        if (!manifest) return;
        const resolved = ordinals
            .map((n) => ({ ordinal: n, entry: manifest.entries[n - 1] }))
            .filter((p): p is { ordinal: number; entry: CitationManifestEntry } => Boolean(p.entry));
        if (resolved.length) setCitation(resolved);
    };

    const pageHighlights = (section && highlighting.highlightsBySlug[section.slug]) || [];
    const pageGlyphs = (section && highlighting.glyphsBySlug[section.slug]) || [];
    const pageSelection =
        section && highlighting.selection?.slug === section.slug ? highlighting.selection.range : null;

    // Las atribuciones, al pie de la última página (o del documento continuo).
    const attributionsBlock =
        attributions.length > 0 ? (
                        <View style={{ borderTopWidth: 1, borderTopColor: tokens.border }} className="mt-8 pt-4">
                            {attributions.map((block) => (
                                <View key={block.sourceId} className="mb-3">
                                    <Text
                                        style={{ color: tokens.textSecondary, fontSize: fontSize * 0.6 }}
                                        className="font-lexend-semibold"
                                    >
                                        {block.title}
                                    </Text>
                                    {block.lines.map((line, i) => (
                                        <Text
                                            key={i}
                                            style={{ color: tokens.textSecondary, fontSize: fontSize * 0.55 }}
                                            className="font-lexend"
                                        >
                                            {line}
                                        </Text>
                                    ))}
                                </View>
                            ))}
                        </View>
        ) : null;

    if (isLoading) {
        return (
            <View className="flex-1 items-center justify-center" style={{ backgroundColor: tokens.background }}>
                <ActivityIndicator color={tokens.accent} />
            </View>
        );
    }

    // Sin datos: un mensaje y dos salidas. Antes era un spinner eterno, y el
    // pastor no sabía si esperar o volver (A2).
    // Sólo sin sermón: si una recarga falla, React Query conserva los datos y
    // el atril no se reemplaza por esta pantalla (revisión de A2).
    if (!sermon) {
        return (
            <View
                className="flex-1 items-center justify-center px-10"
                style={{ backgroundColor: tokens.background }}
            >
                <MaterialIcons name="cloud-off" size={36} color={tokens.textSecondary} />
                <Text
                    style={{ color: tokens.textPrimary, fontSize: 19 }}
                    className="font-lexend-semibold text-center mt-4"
                >
                    {t('common:load_failed')}
                </Text>
                <Text
                    style={{ color: tokens.textSecondary, fontSize: 15, lineHeight: 22 }}
                    className="font-lexend text-center mt-2"
                >
                    {t('common:load_failed_hint')}
                </Text>
                <View className="flex-row mt-6">
                    <TouchableOpacity
                        onPress={() => router.back()}
                        accessibilityRole="button"
                        className="px-6 py-3 rounded-full mr-3"
                        style={{ borderWidth: 1, borderColor: tokens.border }}
                    >
                        <Text style={{ color: tokens.textPrimary }} className="font-lexend-semibold">
                            {t('common:go_back')}
                        </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        onPress={() => refetch()}
                        accessibilityRole="button"
                        className="px-6 py-3 rounded-full"
                        style={{ backgroundColor: tokens.accent }}
                    >
                        <Text style={{ color: tokens.background }} className="font-lexend-semibold">
                            {t('common:retry')}
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>
        );
    }

    return (
        <View className="flex-1" style={{ backgroundColor: tokens.background }}>
            <StatusBar style={tokens.statusBarStyle} hidden={!chromeVisible} />

            {/* Los controles de arriba. En continuo van ENCIMA del documento:
                mostrarlos u ocultarlos no mueve el texto. */}
            <View
                onLayout={(e) => {
                    const height = e.nativeEvent.layout.height;
                    if (continuousOn && height > 0 && band.key !== bandKey) setBand({ key: bandKey, height });
                }}
                style={
                    continuousOn
                        ? { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, backgroundColor: tokens.background }
                        : undefined
                }
            >
                {chromeVisible && (
                    <View
                        className="flex-row items-center justify-between px-2"
                        // Botón + 1 de filete = el alto de barra que la página descuenta.
                        style={{ paddingTop: Math.max(0, insets.top - 1), borderBottomWidth: 1, borderBottomColor: tokens.border }}
                    >
                        <PreachBarButton
                            icon="close"
                            label={t('preach:exit')}
                            caption={cap('preach:bar_exit')}
                            onPress={requestExit}
                            color={tokens.textSecondary}
                        />

                        <View className="flex-row items-center mr-auto">
                            {rehearsing ? <RehearsalBadge tokens={tokens} label={t('preach:rehearsal_badge')} /> : null}
                            {/* Sin conexión: el sermón es la copia del maletín. Un
                                ícono, no un cartel: en el atril sólo tiene que estar
                                a la vista para quien lo busque. */}
                            {offline ? (
                                <View
                                    accessible
                                    accessibilityLabel={t('preach:offline_copy')}
                                    className="flex-row items-center ml-3"
                                >
                                    <MaterialIcons name="cloud-off" size={18} color={tokens.textSecondary} />
                                </View>
                            ) : null}
                        </View>

                        {/* Tres grupos con su nombre (iPad, 2026-12-07): el reloj,
                            lo que cambia qué se ve, y las herramientas. Siete
                            íconos solos y pegados no decían qué hacía cada uno.
                            Cada botón sigue midiendo al menos 44 pt. */}
                        <View className="flex-row items-center">
                            {/* El timer vive abajo, en el tablero (P7). Acá queda
                                sólo arrancarlo y pararlo. */}
                            <PreachBarButton
                                icon={running ? 'pause' : 'play-arrow'}
                                size={28}
                                label={t(running ? 'preach:pause_timer' : 'preach:start_timer')}
                                caption={cap(running ? 'preach:bar_pause' : 'preach:bar_start')}
                                onPress={preachClock.toggle}
                                color={running ? tokens.accent : tokens.textSecondary}
                            />
                            {captioned ? <BarDivider tokens={tokens} /> : null}
                            {/* Manuscrito o bosquejo (C7), a un toque: se cambia
                                en medio del sermón, cuando la idea ya está dicha.
                                Es un interruptor: encendido lleva borde, y al
                                prenderlo un aviso breve dice qué muestra. */}
                            <PreachBarButton
                                icon="format-list-bulleted"
                                // Interruptor: el nombre no cambia, el estado lo dice
                                // «seleccionado» (y Control por voz lo encuentra
                                // por lo que se lee en pantalla).
                                label={t('preach:bar_outline')}
                                hint={t('preach:outline_toggle_hint')}
                                caption={cap('preach:bar_outline')}
                                selected={outlineOn}
                                tokens={tokens}
                                onPress={() => {
                                    ink.setPenActive(false);
                                    if (!outlineOn) showNotice(t('preach:outline_on_hint'), 'hint');
                                    setOutlineView(!outlineOn);
                                }}
                                color={outlineOn ? tokens.accent : tokens.textSecondary}
                            />
                            <PreachBarButton
                                icon="format-list-numbered"
                                label={t('preach:bar_sections')}
                                caption={cap('preach:bar_sections')}
                                onPress={() => setShowSections(true)}
                                color={tokens.textSecondary}
                            />
                            <PreachBarButton
                                icon="menu-book"
                                label={t('bible:title')}
                                caption={cap('preach:bar_bible')}
                                onPress={() => setShowBible(true)}
                                color={tokens.textSecondary}
                            />
                            {captioned ? <BarDivider tokens={tokens} /> : null}
                            {/* El lápiz con candado: predicando se prende
                                manteniéndolo apretado (penPressAction). En
                                bosquejo no hay tinta: queda atenuado pero en su
                                lugar, para que «Bosquejo» no se corra bajo el
                                dedo y un segundo toque no caiga en Pausar. */}
                            <PreachBarButton
                                icon={ink.penActive ? 'draw' : 'edit'}
                                label={t('preach:pen')}
                                caption={cap('preach:bar_pen')}
                                hint={running && !ink.penActive && !outlineOn ? t('preach:pen_locked_hint') : undefined}
                                selected={ink.penActive}
                                disabled={outlineOn}
                                tokens={tokens}
                                onPress={() => pressPen(false)}
                                onLongPress={() => pressPen(true)}
                                color={ink.penActive ? tokens.accent : tokens.textSecondary}
                            />
                            {/* Pantalla negra también con un botón: el gesto de dos
                                dedos no se descubre solo. */}
                            <PreachBarButton
                                icon="dark-mode"
                                label={t('preach:bar_blackout')}
                                hint={t('preach:blackout_hint')}
                                caption={cap('preach:bar_blackout')}
                                onPress={() => setBlackout(true)}
                                color={tokens.textSecondary}
                            />
                            <PreachBarButton
                                icon="tune"
                                label={t('preach:settings')}
                                caption={cap('preach:bar_settings')}
                                onPress={() => setShowSettings(true)}
                                color={tokens.textSecondary}
                            />
                        </View>
                    </View>
                )}

                {/* La línea de vuelo va SIEMPRE, con tablero o sin él: apagarlo
                    dejaba al predicador sin hora y sin saber por dónde va. */}
                {chromeVisible && budgets.length > 0 && statusBarMode !== 'off' && (
                    <PreachStatusBar
                        tokens={tokens}
                        budgets={budgets}
                        elapsedSeconds={shownSeconds(tokens, elapsed)}
                        targetSeconds={targetSeconds}
                        onReading={showReading}
                        readingIndex={sectionIndex}
                        pageIndex={safePageIndex}
                        pageCount={pageCount}
                        showPages={!continuousOn}
                        running={running}
                        numbers={statusBarMode === 'full'}
                        endAt={preachClock.endAt}
                    />
                )}
            </View>

            {/* Con los controles ocultos, un botón en la esquina los trae de
                vuelta (iPad, 2026-12-07): el toque en el centro no se descubre
                solo, y en bosquejo el pastor quedaba sin barra y sin salida. */}
            {!chromeVisible && !blackout ? (
                <ShowControlsHandle
                    // Sin barra de estado, la zona segura de arriba puede ser 0.
                    top={Math.max(insets.top, 8)}
                    tokens={tokens}
                    label={t('preach:show_controls')}
                    onPress={() => setChromeVisible(true)}
                />
            ) : null}

            {/* Swipe horizontal para pasar página, además de las zonas de tap.
                Se decide al SOLTAR (handleTap), contra el punto de partida
                anotado al bajar el dedo: los manejadores del sistema de
                respuesta pasados a Pressable quedaban pisados por los suyos y
                el deslizamiento nunca pasaba página (revisión de A3). */}
            <TapTargetsContext.Provider value={tapTargets}>
            <Pressable
                className="flex-1"
                onPress={(e) => handleTap(e.nativeEvent.pageX)}
                onTouchStart={(e) => {
                    stopTouch.current =
                        continuousOn && isStopTouch(Date.now(), lastScrollAt.value, byHand.current);
                    swipeStart.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
                    if (gate.touchStart(e.nativeEvent.touches, Date.now())) setBlackout(true);
                }}
            >
                <Animated.ScrollView
                    ref={scrollRef}
                    onScroll={onScroll}
                    scrollEventThrottle={16}
                    onLayout={(e) => {
                        const height = e.nativeEvent.layout.height;
                        viewport.current = { ...viewport.current, height };
                        viewportHeightSV.set(height);
                        e.currentTarget.measureInWindow((_x, y) => {
                            viewport.current = { ...viewport.current, windowY: y };
                        });
                    }}
                    onContentSizeChange={(_w, h) => {
                        contentHeight.current = h;
                        contentHeightSV.set(h);
                        setContentSize(h);
                    }}
                    // Desplazar a mano suelta el foco: el próximo toque lo pone
                    // en la primera idea a la vista.
                    onScrollBeginDrag={() => {
                        byHand.current = { dragging: true, momentum: false };
                        setContinuousFocus(null);
                    }}
                    onScrollEndDrag={() => {
                        byHand.current = { ...byHand.current, dragging: false };
                    }}
                    // La inercia que deja un deslizamiento (iOS no la avisa para
                    // un desplazamiento animado del propio atril).
                    onMomentumScrollBegin={() => {
                        byHand.current = { ...byHand.current, momentum: true };
                    }}
                    onMomentumScrollEnd={() => {
                        byHand.current = { ...byHand.current, momentum: false };
                    }}
                    // Marcando, el dedo arrastra la selección, no el documento.
                    scrollEnabled={!(continuousOn && highlighting.selection !== null)}
                    contentContainerStyle={{
                        // Sin medida en píxeles: PreachSectionBody se centra a
                        // sí mismo en 48 ch (D1). Esto es solo respiro mínimo.
                        paddingHorizontal: 24,
                        paddingTop: scrollContentTop,
                        paddingBottom: insets.bottom + 56,
                    }}
                >
                    {probe}
                    <View
                        style={{
                            width: measure,
                            alignSelf: 'center',
                            // Sin esto, mientras se miden las alturas se ve el
                            // movimiento entero de un flash antes de paginar.
                            opacity: showReading || (measure && (outlineOn || !measuring)) ? 1 : 0,
                        }}
                    >
                        {pageProbe}
                        {/* Guía de mirada al 66 % de la medida: se lee de
                            corrido hasta acá y el resto se dice mirando a la
                            gente. Sólo tiene sentido con la medida clavada. */}
                        {gazeLine && measure ? (
                            <View
                                pointerEvents="none"
                                style={{
                                    position: 'absolute',
                                    top: 0,
                                    bottom: 0,
                                    left: measure * GAZE_LINE_RATIO,
                                    width: 1,
                                    backgroundColor: tokens.accent,
                                    opacity: 0.35,
                                }}
                            />
                        ) : null}
                        {continuousOn ? (
                            <View onLayout={(e) => setContinuousTop(e.nativeEvent.layout.y)}>
                                <ContinuousSermon
                                    sections={continuousSections}
                                    reading={
                                        passage ? (
                                            <PreachReadingPage
                                                passage={passage}
                                                tokens={tokens}
                                                fontSize={fontSize}
                                                face={deliveryFace}
                                                onTapAt={handleTap}
                                            />
                                        ) : null
                                    }
                                    headerFor={headerFor}
                                    footer={attributionsBlock}
                                    outline={outlineOn}
                                    tokens={tokens}
                                    fontSize={fontSize}
                                    face={deliveryFace}
                                    senseLines={senseLines}
                                    hangingIndent={hangingIndent}
                                    collapseQuotes={collapseQuotes}
                                    highlights={highlighting.highlightsBySlug}
                                    glyphs={highlighting.glyphsBySlug}
                                    selection={highlighting.selection}
                                    onSelectionChange={highlighting.beginSelection}
                                    onSelectionEnd={highlighting.endSelection}
                                    onTapAt={handleTap}
                                    live={liveTouch}
                                    onPressCitation={openCitation}
                                    onPressReference={setVerseRef}
                                    onPressApparatus={setApparatus}
                                    // En coordenadas del TEXTO: la pantalla más lo desplazado.
                                    onUnitLayout={(slug, start, rect) =>
                                        ink.rememberBlock(slug, start, { ...rect, y: rect.y + scrollY.value })
                                    }
                                    layoutKey={inkLayoutKey}
                                    isBlockDimmed={
                                        focusOn ? (i) => isDimmed(allKinds, continuousFocus, i) : undefined
                                    }
                                    onBlockTop={(slug, index, y) => blockTops.current.set(`${slug}|${index}`, y)}
                                    onSectionTop={(index, y) =>
                                        setSectionTops((tops) => {
                                            if (tops[index] === y) return tops;
                                            const next = [...tops];
                                            next[index] = y;
                                            return next;
                                        })
                                    }
                                />
                            </View>
                        ) : null}
                        {!continuousOn && showReading && passage ? (
                            <PreachReadingPage
                                passage={passage}
                                tokens={tokens}
                                fontSize={fontSize}
                                face={deliveryFace}
                                onTapAt={handleTap}
                            />
                        ) : null}
                        {!continuousOn && !showReading && safePageIndex === 0 ? pageHeader : null}
                        {!continuousOn && !showReading && resumeMark === `${sectionIndex}|${safePageIndex}` ? (
                            <View
                                pointerEvents="none"
                                accessible={false}
                                style={{
                                    position: 'absolute',
                                    left: -fontSize * 0.55,
                                    top: fontSize * 0.2,
                                    width: 4,
                                    height: fontSize * 1.15,
                                    borderRadius: 2,
                                    backgroundColor: tokens.accent,
                                }}
                            />
                        ) : null}

                    {!continuousOn && !showReading && outlineOn ? (
                        <PreachOutline
                            items={outline}
                            tokens={tokens}
                            fontSize={fontSize}
                            face={deliveryFace}
                            onTapAt={handleTap}
                        />
                    ) : null}

                    {continuousOn || showReading || outlineOn || !section ? null : <PreachSectionBody
                        blocks={pageBlocks}
                        isBlockDimmed={focusOn ? (i) => isDimmed(pageKinds, effectiveFocus, i) : undefined}
                        collapseQuotes={collapseQuotes}
                        highlights={pageHighlights}
                        glyphs={pageGlyphs}
                        fontSize={fontSize}
                        tokens={tokens}
                        senseLines={senseLines}
                        face={deliveryFace}
                        hangingIndent={hangingIndent}
                        onBlockLayout={(start, rect) => ink.rememberBlock(section.slug, start, rect)}
                        layoutKey={inkLayoutKey}
                        onTapAt={handleTap}
                        live={liveTouch}
                        onPressApparatus={setApparatus}
                        selection={pageSelection}
                        onSelectionChange={(range) => highlighting.beginSelection(section.slug, range)}
                        onSelectionEnd={(range, y) => highlighting.endSelection(section.slug, range, y)}
                        onPressCitation={openCitation}
                        onPressReference={setVerseRef}
                    />}

                    {/* Asomo: dos renglones de lo que viene, atenuados. Avisa
                        que el bloque sigue, y quita la duda de si la página
                        terminó la idea o la cortó. */}
                    {nextPeek && !showReading && !continuousOn ? (
                        <View
                            pointerEvents="none"
                            style={{ marginTop: fontSize * 0.6, opacity: 0.32 }}
                        >
                            <Text
                                numberOfLines={2}
                                style={{
                                    color: tokens.textPrimary,
                                    fontSize,
                                    lineHeight: fontSize * 1.4,
                                }}
                                className="font-lexend"
                            >
                                {nextPeek}
                            </Text>
                        </View>
                    ) : null}

                    {!continuousOn &&
                        !showReading &&
                        sectionIndex === sections.length - 1 &&
                        safePageIndex === pageCount - 1 &&
                        attributionsBlock}
                    </View>
                </Animated.ScrollView>
                {continuousOn && scrollMark !== null ? (
                    <View
                        pointerEvents="none"
                        accessible={false}
                        style={{
                            position: 'absolute',
                            top: scrollMark,
                            left: Math.max(4, (width - (measure ?? width - 48)) / 2 - fontSize * 0.55),
                            width: 4,
                            height: fontSize * 1.15,
                            borderRadius: 2,
                            backgroundColor: tokens.accent,
                        }}
                    />
                ) : null}
            </Pressable>
            </TapTargetsContext.Provider>

            {/* P7 — el tercio inferior es el tablero: timer y riel, los dos
                datos que se consultan de reojo desde el atril. */}
            {panelMode !== 'off' && budgets.length > 0 && (
                <View style={{ paddingBottom: insets.bottom }}>
                    <PreachInstrumentPanel
                        tokens={tokens}
                        fontSize={fontSize}
                        budgets={budgets}
                        elapsedSeconds={shownSeconds(tokens, elapsed)}
                        sectionSpentSeconds={sectionSpent}
                        onReading={showReading}
                        readingIndex={sectionIndex}
                        pageIndex={safePageIndex}
                        pageCount={pageCount}
                        showPages={!continuousOn}
                        height={panelHeight}
                        numbers={panelMode === 'full'}
                    />
                </View>
            )}

            {/* Riel de secciones */}
            <Modal
                visible={showSections}
                transparent
                animationType={tokens.animations ? 'slide' : 'none'}
                onRequestClose={() => setShowSections(false)}
            >
                <Pressable className="flex-1 bg-black/40" onPress={() => setShowSections(false)}>
                    <View
                        className="mt-auto rounded-t-2xl px-6 pt-5"
                        style={{ backgroundColor: tokens.surface, paddingBottom: insets.bottom + 20, maxHeight: '70%' }}
                    >
                        <Text style={{ color: tokens.textPrimary }} className="font-lexend-semibold text-lg mb-3">
                            {t('preach:sections')}
                        </Text>
                        <ScrollView>
                            {passage ? (
                                <TouchableOpacity
                                    onPress={() => {
                                        setOnReadingPage(true);
                                        // El tiempo pasa a ser de la Lectura (en páginas nadie lo
                                        // movía: el tablero quedaba en 0:00 y el movimiento de
                                        // antes seguía sumando y avisando; revisión adversarial).
                                        preachClock.moveTo(READING_SLUG);
                                        setShowSections(false);
                                        if (continuousOn) scrollToY(0);
                                    }}
                                    className="py-3"
                                >
                                    <Text
                                        style={{ color: showReading ? tokens.accent : tokens.textPrimary }}
                                        className="font-lexend text-base"
                                    >
                                        {t('preach:reading_label')} · {passage.title}
                                    </Text>
                                </TouchableOpacity>
                            ) : null}
                            {sections.map((s, i) => (
                                <TouchableOpacity
                                    key={s.slug}
                                    onPress={() => {
                                        setOnReadingPage(false);
                                        // Saltar a un movimiento: el foco arranca arriba.
                                        setFocus({ index: null, arrival: 1 });
                                        goTo(i);
                                        setShowSections(false);
                                    }}
                                    className="py-3"
                                >
                                    <Text
                                        style={{ color: !showReading && i === sectionIndex ? tokens.accent : tokens.textPrimary }}
                                        className="font-lexend text-base"
                                    >
                                        {s.title || t('preach:opening')}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                    </View>
                </Pressable>
            </Modal>

            {/* La Biblia sin salir del sermón: abre en la referencia propia. */}
            <BibleConsultSheet
                // Abre en la referencia tocada, o en la del sermón. La key la
                // remonta: el cajón fija su libro al montarse.
                key={bibleRefs?.join('|') ?? 'sermon'}
                visible={showBible}
                tokens={tokens}
                face={deliveryFace}
                fontSize={fontSize}
                references={bibleRefs ?? sermon.bibleReferences ?? []}
                onClose={() => {
                    setShowBible(false);
                    setBibleRefs(null);
                }}
            />

            {/* El versículo de una referencia tocada en el manuscrito (C7):
                sin salir de la página. «Abrir en la Biblia» lleva al cajón. */}
            <VersePopup
                reference={verseRef}
                passage={verseRef ? versePassage(verseRef) : null}
                tokens={tokens}
                fontSize={fontSize}
                face={deliveryFace}
                onOpenInBible={() => {
                    if (verseRef) setBibleRefs([verseRef]);
                    setVerseRef(null);
                    setShowBible(true);
                }}
                onClose={() => setVerseRef(null)}
            />

            {/* Ajustes: modo de luz, tipografía, corte de línea, duración */}
            <PreachSettingsSheet
                visible={showSettings}
                onClose={() => setShowSettings(false)}
                tokens={tokens}
                readingMode={readingMode}
                setReadingMode={setReadingMode}
                fontSize={fontSize}
                setFontSize={setFontSize}
                senseLines={senseLines}
                setSenseLines={setSenseLines}
                gazeLine={gazeLine}
                setGazeLine={setGazeLine}
                statusBarMode={statusBarMode}
                setStatusBarMode={setStatusBarMode}
                panelMode={panelMode}
                setPanelMode={setPanelMode}
                panelRatio={panelRatio}
                setPanelRatio={setPanelRatio}
                deliveryFace={deliveryFace}
                setDeliveryFace={setDeliveryFace}
                hangingIndent={hangingIndent}
                setHangingIndent={setHangingIndent}
                readingPage={readingPageOn}
                setReadingPage={setReadingPageOn}
                readingFocus={readingFocus}
                setReadingFocus={setReadingFocus}
                collapseQuotes={collapseQuotes}
                setCollapseQuotes={setCollapseQuotes}
                lockOrientation={puedeBloquearOrientacion ? lockOrientation : undefined}
                setLockOrientation={setLockOrientation}
                continuousReading={continuousOn}
                setContinuousReading={changeContinuous}
                brightness={preachBrightness}
                setBrightness={setPreachBrightness}
                targetMinutes={targetMinutes}
                // Cambiar la duración ya no pone el reloj en cero (A4).
                onPickDuration={(min) => id && setTargetMinutes(id, min)}
                endAt={preachClock.endAt}
                onToggleEndAt={() =>
                    preachClock.setEndAt((at) =>
                        at !== null ? null : suggestedEndAt(Date.now(), targetMinutes * 60 - elapsed),
                    )
                }
                onShiftEndAt={(delta) =>
                    preachClock.setEndAt((at) => (at === null ? at : shiftEndAt(at, delta, Date.now())))
                }
                // Volver a cero, a mano: para un ensayo que se repite, o si el
                // reloj quedó mal. Antes no había forma.
                onResetClock={preachClock.reset}
                budgets={budgets}
                onSetBudget={(slug, seconds) => setBudgetOverride(`${id}|${slug}`, seconds)}
            />

            {/* Popover de cita [N] — primer cliente del citationManifest */}
            <Modal
                visible={citation !== null}
                transparent
                animationType={tokens.animations ? 'fade' : 'none'}
                onRequestClose={() => setCitation(null)}
            >
                <Pressable className="flex-1 bg-black/50 items-center justify-center px-8" onPress={() => setCitation(null)}>
                    <View className="rounded-2xl p-6 w-full max-w-2xl" style={{ backgroundColor: tokens.surface }}>
                        {(citation ?? []).map(({ ordinal, entry }) => (
                            <View key={ordinal} className="mb-4">
                                <Text style={{ color: tokens.accent }} className="font-lexend-semibold text-sm mb-1">
                                    [{ordinal}] {entry.title}
                                </Text>
                                {entry.author ? (
                                    <Text style={{ color: tokens.textSecondary }} className="font-lexend text-xs mb-1">
                                        {entry.author}
                                        {entry.page ? ` · ${t('preach:page')} ${entry.page}` : ''}
                                    </Text>
                                ) : null}
                                <Text style={{ color: tokens.textPrimary }} className="font-lexend text-base leading-6">
                                    “{entry.excerpt}”
                                </Text>
                            </View>
                        ))}
                    </View>
                </Pressable>
            </Modal>

            {/* Cita plegada (opción): se lee en capa, con tipografía de lectura.
                Antes el interlineado era fijo (24 pt para ~21 de texto): las
                líneas salían pegadas, lo vio el fundador. */}
            <VersePopup
                reference={apparatus === null ? null : ''}
                passage={apparatus === null ? null : { title: '', verses: [{ number: 0, text: apparatus }] }}
                tokens={tokens}
                fontSize={fontSize}
                face={deliveryFace}
                onClose={() => setApparatus(null)}
            />

            {/* Marcas: popover contextual junto a lo que se seleccionó. Un
                panel inferior tapaba el tablero y obligaba a mirar a otro
                lado del que se estaba marcando. */}
            <MarkPopover
                visible={highlighting.popoverOpen}
                tokens={tokens}
                anchorY={highlighting.popoverY}
                screenHeight={screenHeight}
                currentColor={highlighting.pendingColor}
                currentStyle={highlighting.pendingStyle}
                onPick={highlighting.applyMark}
                onRemove={highlighting.removeMark}
                onClose={highlighting.close}
                glyphs={{ current: highlighting.pendingGlyph, onPick: highlighting.applyGlyph }}
            />

            {/* Tinta encima de todo. Con el lápiz apagado la capa es
                transparente al tacto: predicar no puede quedar detrás de una
                capa de dibujo. */}
            <PreachNotice notice={notice} tokens={tokens} bottom={insets.bottom} />
            {outlineOn ? null : <InkLayer
                tokens={tokens}
                notes={inkVisible ? ink.notes : []}
                anchorRectFor={ink.anchorRectFor}
                bodySize={fontSize}
                penActive={ink.penActive && inkVisible}
                anchorAt={ink.anchorAt}
                onFinishStroke={ink.addStroke}
                color={ink.penColor}
                tool={ink.tool}
                strokeWidthEm={ink.tool === 'highlighter' ? INK_WIDTH.highlighter : INK_WIDTH[ink.width]}
                pencilOnly={pencilOnly}
                onFingerGesture={handleFingerOnInk}
                eraser={ink.eraser}
                onErase={ink.eraseStroke}
                top={chromeTop}
                bottom={panelHeight + insets.bottom}
                // En continuo la tinta se corre con el documento, y con el
                // lápiz activo la capa lo desplaza (dos dedos; con «sólo
                // Apple Pencil», uno), como en la Biblia.
                scrollOffset={continuousOn ? scrollY : undefined}
                onScrollTo={continuousOn ? scrollInkTo : undefined}
            />}

            {/* Barra del lápiz: colores, goma y salida. Va DESPUÉS de la capa
                para quedar por encima — si quedara debajo, la propia capa
                taparía el botón de salir y no habría cómo apagar el lápiz. */}
            {ink.penActive ? (
                <InkToolbar
                    tokens={tokens}
                    ink={ink}
                    visible={inkVisible}
                    onToggleVisible={() => setInkVisible(!inkVisible)}
                    pencilOnly={{ on: pencilOnly, toggle: () => setPencilOnly(!pencilOnly) }}
                    clearOptions={[
                        {
                            label: t(continuousOn ? 'preach:ink_clear_screen' : 'preach:ink_clear_page'),
                            // Lo que está dibujado en ESTA página: las notas
                            // cuya oración se ve ahora. En continuo, las que
                            // están en la pantalla.
                            onPress: () =>
                                ink.clearNotes(
                                    ink.notes.filter((n) => {
                                        const rect = ink.anchorRectFor(n);
                                        if (!rect) return false;
                                        if (!continuousOn) return true;
                                        const top = viewport.current.windowY + scrollY.value;
                                        return rect.y + rect.height >= top && rect.y <= top + viewport.current.height;
                                    }),
                                ),
                        },
                        { label: t('preach:ink_clear_sermon'), onPress: () => ink.clearNotes(ink.allNotes) },
                    ]}
                    onDone={() => {
                        ink.setPenActive(false);
                        ink.setEraser(false);
                    }}
                    style={{ position: 'absolute', right: 20, bottom: panelHeight + insets.bottom + 20 }}
                />
            ) : null}

            {/* Salida: informe del ensayo y registro de la predicación (F3).
                No es un modal apurado — al bajar del púlpito hay algo que
                decir sobre lo que acaba de pasar. */}
            <PreachExitSheet
                visible={showExit}
                tokens={tokens}
                report={buildRehearsalReport(budgets, preachClock.spent)}
                sermonId={id ?? ''}
                elapsedSeconds={elapsed}
                onClose={() => setShowExit(false)}
                initialKind={rehearsing ? 'rehearsal' : 'preaching'}
                onLeave={() => {
                    setShowExit(false);
                    preachClock.finish();
                    router.back();
                }}
            />

            {/* Teclas del pedal y doble toque del Pencil (lote 6). Detrás de
                todo y sin toques: sólo escucha. */}
            {AtrilTeclasView ? (
                <AtrilTeclasView
                    teclas={!overlayOpen}
                    // Sólo con la tinta a la vista: si no, la goma cambiaba sin
                    // que se viera y al volver el lápiz borraba.
                    lapiz={ink.penActive && inkVisible && !outlineOn && !overlayOpen}
                    onTecla={(e) => handleKey(e.nativeEvent.codigo, e.nativeEvent.mayus, e.nativeEvent.otroModificador)}
                    onDobleToqueLapiz={(e) => handlePencilDoubleTap(e.nativeEvent.accion)}
                    pointerEvents="none"
                    style={{ position: 'absolute', width: 1, height: 1, left: 0, top: 0 }}
                />
            ) : null}

            {/* Blackout: pantalla negra total; un tap la retira */}
            {blackout && (
                <Pressable
                    onPress={() => setBlackout(false)}
                    className="absolute inset-0"
                    // Encima de TODO: los controles del documento continuo van
                    // en una franja con zIndex, y sin esto quedaban prendidos
                    // sobre la pantalla negra (revisión adversarial).
                    style={{ backgroundColor: '#000000', zIndex: 100, elevation: 100 }}
                />
            )}
        </View>
    );
}
