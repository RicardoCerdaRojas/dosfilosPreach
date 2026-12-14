import React, { useEffect, useRef } from 'react';
import { GestureResponderEvent, LayoutRectangle, Text, View, useWindowDimensions } from 'react-native';
import type { ReadingUnit } from '@dosfilos/domain';
import { findBibleReferences, splitWords } from '@dosfilos/domain';

import { formattedFont, type FaceFamilies } from '@/core/theme/typography';
import { tokenizeCitations } from '@/core/utils/sermonSections';
import { wordTapAction } from '@/presentation/screens/sermons/preachGestures';
import { measureInWindow, rectUnder, useTapTargets, type TapTarget } from './preachTapTargets';

/** Subrayado, tachado, los dos o ninguno. */
const decorationOf = (underline: boolean, strike: boolean) =>
    underline && strike ? 'underline line-through' : strike ? 'line-through' : underline ? 'underline' : 'none';

/** Una palabra con su rango en el cuerpo CRUDO y su rectángulo en pantalla. */
interface PlacedWord {
    text: string;
    sourceStart: number;
    sourceEnd: number;
    /** Marcadores `[N]` que contiene, si es que la palabra es uno. */
    ordinals: number[] | null;
    /** La referencia bíblica de la que es parte («Jonás 4:2»), si alguna. */
    reference: string | null;
    /** A qué oración pertenece. */
    unit: number;
    /** Es la primera palabra de un renglón que el pastor cortó a mano. */
    breaksLine: boolean;
    /** Formato del editor que le toca (`INLINE_FORMAT_RULE`). */
    format: { bold?: boolean; italic?: boolean; underline?: boolean };
    /** Está dentro de una referencia bíblica, aunque no se pueda tocar. */
    inReference: boolean;
}

/** Renglones de una oración, desde el borde de arriba del párrafo. */
export interface UnitLines {
    top: number;
    bottom: number;
}

/**
 * Dónde empieza y termina cada oración, con los rectángulos de sus palabras.
 * Una oración sin palabras (no debería haberla) se pega al final de la
 * anterior, con alto cero. `null` si falta medir alguna palabra.
 */
export function unitLinesFrom(
    wordUnits: readonly number[],
    unitCount: number,
    rects: ReadonlyMap<number, { y: number; height: number }>,
): UnitLines[] | null {
    const lines: (UnitLines | null)[] = Array.from({ length: unitCount }, () => null);
    for (let i = 0; i < wordUnits.length; i += 1) {
        const rect = rects.get(i);
        if (!rect) return null;
        const u = wordUnits[i]!;
        const current = lines[u];
        const top = rect.y;
        const bottom = rect.y + rect.height;
        lines[u] = current ? { top: Math.min(current.top, top), bottom: Math.max(current.bottom, bottom) } : { top, bottom };
    }
    let previous = 0;
    return lines.map((line) => {
        const resolved = line ?? { top: previous, bottom: previous };
        previous = resolved.bottom;
        return resolved;
    });
}

/**
 * Umbral del long press propio. El de RN son ~500 ms y no se puede bajar. Al
 * preparar, 240 ms: el gesto se siente inmediato. Predicando (reloj en
 * marcha), 450 ms: un pulgar apoyado en el atril abría el panel de resaltado
 * frente a la congregación (lote «Domingo seguro»).
 */
const LONG_PRESS_MS = 240;
const LIVE_LONG_PRESS_MS = 450;

export interface SelectionRange {
    start: number;
    end: number;
}

interface Props {
    units: ReadingUnit[];
    fontSize: number;
    lineHeight: number;
    color: string;
    /** Rango en curso, para pintar la selección mientras el dedo se mueve. */
    selection: SelectionRange | null;
    /** Estilo por palabra ya resuelto desde las marcas guardadas. */
    styleAt: (sourceStart: number) => { background?: string; underline?: boolean; strike?: boolean } | null;
    /**
     * Marca de predicador sobre la palabra que EMPIEZA en este rango (C7), o
     * `null`. Se dibuja encima, sin ocupar lugar: la paginación no cambia.
     */
    glyphAt?: (sourceStart: number, sourceEnd: number) => string | null;
    glyphColor?: string;
    onSelectionChange: (range: SelectionRange | null) => void;
    onSelectionEnd: (range: SelectionRange, atY: number) => void;
    onTapAt: (pageX: number) => void;
    onPressCitation: (ordinals: number[]) => void;
    /**
     * Tocar una referencia bíblica del manuscrito muestra el versículo sin
     * salir de la página (C7). Antes sólo había el botón de la cabecera, que
     * abría la primera referencia del sermón.
     */
    onPressReference?: (reference: string) => void;
    /** Color de las referencias que se pueden tocar. */
    referenceColor?: string;
    selectionColor: string;
    /** Clase de NativeWind de la familia elegida (font-lexend, font-literata…). */
    faceClass: string;
    /**
     * Sangría francesa, en unidades del cuerpo: la primera línea arranca en el
     * margen y las siguientes entran. Marca dónde EMPIEZA cada párrafo, que es
     * lo que el ojo busca al volver del público.
     */
    hangingIndent?: number;
    /**
     * Es la continuación de un párrafo que empezó en la página anterior
     * (paginación por oración): su primer renglón no sale de la sangría.
     */
    continued?: boolean;
    /**
     * Renglones de cada oración, cuando todas las palabras ya se ubicaron. Lo
     * usan la paginación (para cortar entre oraciones) y la tinta (para
     * anclar a la oración).
     */
    onUnitLines?: (lines: UnitLines[]) => void;
    /** Es Escritura: los números de versículo van discretos (chicos y atenuados). */
    verseNumbers?: boolean;
    /**
     * Las familias de la letra elegida, para la negrita y la cursiva que el
     * pastor marcó en el editor (`INLINE_FORMAT_RULE`). Sin ellas, el
     * formato no se dibuja.
     */
    faceFamilies?: FaceFamilies;
    verseNumberColor?: string;
    /**
     * Predicando (reloj en marcha y sin VoiceOver): los costados pasan página
     * aunque caigan en una cita, y marcar pide mantener más el dedo.
     */
    live?: boolean;
}

/**
 * Párrafo con selección POR PALABRA (arrastrando el dedo).
 *
 * POR QUÉ SE RENDERIZA PALABRA POR PALABRA. En React Native un `<Text>`
 * anidado no es una vista: no reporta `onLayout` y no se puede saber dónde
 * cayó cada palabra en pantalla. Sin esa geometría no hay forma de resolver
 * qué se está seleccionando mientras el dedo se mueve. Por eso cada palabra
 * es una `<View>` en una fila que envuelve — se paga en cantidad de nodos y
 * se gana lo único que el pastor pidió: ver lo que está por marcar antes de
 * marcarlo.
 *
 * El espacio entre palabras va DENTRO de cada palabra (marginRight), no como
 * nodo aparte: así la selección no puede quedar "entre" dos palabras.
 */
export function SelectableParagraph({
    units,
    fontSize,
    lineHeight,
    color,
    selection,
    styleAt,
    glyphAt,
    glyphColor,
    onSelectionChange,
    onSelectionEnd,
    onTapAt,
    onPressCitation,
    onPressReference,
    referenceColor,
    selectionColor,
    faceClass,
    hangingIndent = 0,
    continued = false,
    onUnitLines,
    verseNumbers = false,
    faceFamilies,
    verseNumberColor,
    live = false,
}: Props) {
    const longPressMs = live ? LIVE_LONG_PRESS_MS : LONG_PRESS_MS;
    const { width: screenWidth } = useWindowDimensions();
    const rects = useRef<Map<number, LayoutRectangle>>(new Map());
    const reportedLines = useRef('');
    const anchor = useRef<PlacedWord | null>(null);
    const container = useRef<View | null>(null);
    /**
     * Origen del contenedor en coordenadas de PANTALLA.
     *
     * Hace falta porque los rectángulos de las palabras llegan relativos al
     * contenedor, mientras que el toque sólo trae `pageX/pageY` fiables. Usar
     * `locationX/locationY` fue el bug: en RN son relativas al elemento que
     * recibió el toque —cada palabra es su propia vista—, así que al arrastrar
     * llegaban valores casi en cero y la búsqueda resolvía siempre la primera
     * palabra del párrafo. De ahí que seleccionara todo hacia atrás.
     */
    const origin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
    const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pressStart = useRef<{ x: number; y: number } | null>(null);

    const words: PlacedWord[] = [];
    units.forEach((unit, unitIndex) => {
        const references = onPressReference || verseNumbers ? findBibleReferences(unit.text) : [];
        splitWords(unit.text).forEach((w, wordIndex) => {
            const tokens = tokenizeCitations(w.text);
            const citation = tokens.find((t) => t.kind === 'citation');
            const span = references.find((r) => w.start < r.end && w.end > r.start);
            // El formato de la palabra es el de su primera LETRA: en «*Jehová*»
            // o «(<u>Dios</u>)» el primer carácter es una comilla o un paréntesis
            // sin formato (revisión adversarial).
            const letter = w.start + Math.max(0, w.text.search(/[0-9A-Za-zÀ-ÖØ-öø-ɏͰ-ϿЀ-ӿ\u0590-\u05FF]/));
            const mark = unit.marks?.find((m) => letter >= m.start && letter < m.end);
            // Dónde está la palabra en el cuerpo crudo: por el mapa de la
            // oración, no sumando. Entre medio pudo haber marcas que no se leen
            // (`**`, `<u>`) y la suma la corría (revisión adversarial).
            const map = unit.sourceMap;
            const sourceStart = map?.[w.start] ?? unit.sourceStart + w.start;
            const sourceEnd = (map?.[w.end - 1] ?? unit.sourceStart + w.end - 1) + 1;
            const reference = onPressReference ? span : undefined;
            words.push({
                text: w.text,
                sourceStart,
                sourceEnd,
                ordinals: citation && citation.kind === 'citation' ? citation.ordinals : null,
                reference: reference?.reference ?? null,
                unit: unitIndex,
                breaksLine: wordIndex === 0 && !!unit.lineBreak && unitIndex > 0,
                format: { bold: mark?.bold, italic: mark?.italic, underline: mark?.underline },
                inReference: !!span,
            });
        });
    });

    // Con «sólo Apple Pencil» la capa de tinta tapa el párrafo: el dedo no
    // llega a sus citas ni referencias. La pantalla pregunta aquí qué hay
    // bajo el dedo (`preachTapTargets`). Sólo se anota si algo se puede abrir.
    const tapTargets = useTapTargets();
    const tappable = words.some((w) => w.ordinals !== null || w.reference !== null);
    // Las palabras de ESTE render, para el buscador: se anota una vez y no en
    // cada render (las palabras se arman de nuevo cada vez).
    const placedWords = useRef<PlacedWord[]>([]);
    useEffect(() => {
        placedWords.current = words;
    });
    useEffect(() => {
        if (!tapTargets || !tappable) return;
        return tapTargets.register(async (pageX, pageY) => {
            // Se mide ahora: en el documento continuo el párrafo se desplazó.
            const at = await measureInWindow(container.current);
            if (!at) return null;
            // Sólo las palabras de ahora: al pasar de página el párrafo se
            // reusa con menos palabras y quedan posiciones de la anterior.
            const placed = placedWords.current;
            const live = [...rects.current.entries()].filter(([i]) => i < placed.length);
            const hit = rectUnder(live, pageX - at.x, pageY - at.y);
            if (!hit) return null;
            const word = placed[hit.key];
            const target: TapTarget | null = word?.ordinals
                ? { kind: 'citation', ordinals: word.ordinals }
                : word?.reference
                  ? { kind: 'reference', reference: word.reference }
                  : null;
            return { target, distance: hit.distance };
        });
    }, [tapTargets, tappable]);

    const wordAt = (pageX: number, pageY: number): PlacedWord | null => {
        const x = pageX - origin.current.x;
        const y = pageY - origin.current.y;
        let closest: PlacedWord | null = null;
        let closestDistance = Number.POSITIVE_INFINITY;
        for (const [index, rect] of rects.current.entries()) {
            const word = words[index];
            if (!word) continue;
            if (y < rect.y || y > rect.y + rect.height) continue;
            // Dentro del renglón, la palabra más cercana en X. Así el dedo no
            // tiene que caer exacto: en el atril nunca cae exacto.
            const distance = Math.abs(x - (rect.x + rect.width / 2));
            if (distance < closestDistance) {
                closestDistance = distance;
                closest = word;
            }
        }
        return closest;
    };

    const reportLines = () => {
        if (!onUnitLines) return;
        const lines = unitLinesFrom(
            words.map((w) => w.unit),
            units.length,
            rects.current,
        );
        if (!lines) return;
        const signature = lines.map((l) => `${l.top}:${l.bottom}`).join('|');
        if (signature === reportedLines.current) return;
        reportedLines.current = signature;
        onUnitLines(lines);
    };

    const rangeBetween = (a: PlacedWord, b: PlacedWord): SelectionRange => ({
        start: Math.min(a.sourceStart, b.sourceStart),
        end: Math.max(a.sourceEnd, b.sourceEnd),
    });

    // Props de responder en crudo, no PanResponder: crearlo con useRef obliga a
    // leer `.current` durante el render, que el compilador de React prohíbe.
    // Así los handlers son funciones normales y ven las palabras de este
    // render, sin refs de por medio.
    const cancelPress = () => {
        if (pressTimer.current) clearTimeout(pressTimer.current);
        pressTimer.current = null;
        pressStart.current = null;
    };

    /**
     * Long press propio en vez del de `Text`: el de RN tarda ~500 ms y no se
     * puede bajar. A 240 ms el gesto se siente inmediato y sigue sin dispararse
     * por un roce.
     */
    const handleTouchStart = (e: GestureResponderEvent) => {
        const { pageX, pageY } = e.nativeEvent;
        // En el documento continuo el texto se desplaza y `onLayout` no se
        // entera: con el origen medido al armar, un toque largo después de
        // bajar marcaba otro renglón o nada (revisión adversarial). Se vuelve
        // a medir en cada toque, antes de que venza la espera.
        container.current?.measureInWindow((x, y) => {
            origin.current = { x, y };
        });
        pressStart.current = { x: pageX, y: pageY };
        cancelTimerOnly();
        pressTimer.current = setTimeout(() => {
            const word = wordAt(pageX, pageY);
            if (!word) return;
            anchor.current = word;
            onSelectionChange({ start: word.sourceStart, end: word.sourceEnd });
        }, longPressMs);
    };

    const cancelTimerOnly = () => {
        if (pressTimer.current) clearTimeout(pressTimer.current);
        pressTimer.current = null;
    };

    const handleTouchMove = (e: GestureResponderEvent) => {
        // Si el dedo se fue antes de que prendiera la selección, era un swipe
        // o un scroll: se cancela para no robarle el gesto a la navegación.
        if (anchor.current || !pressStart.current) return;
        const { pageX, pageY } = e.nativeEvent;
        const moved =
            Math.abs(pageX - pressStart.current.x) + Math.abs(pageY - pressStart.current.y);
        if (moved > 12) cancelTimerOnly();
    };

    const handleMove = (e: GestureResponderEvent) => {
        if (!anchor.current) return;
        const word = wordAt(e.nativeEvent.pageX, e.nativeEvent.pageY);
        if (word) onSelectionChange(rangeBetween(anchor.current, word));
    };

    const handleRelease = (e: GestureResponderEvent) => {
        cancelPress();
        if (!anchor.current) return;
        const word = wordAt(e.nativeEvent.pageX, e.nativeEvent.pageY) ?? anchor.current;
        const range = rangeBetween(anchor.current, word);
        anchor.current = null;
        onSelectionEnd(range, e.nativeEvent.pageY);
    };

    const handleTerminate = () => {
        cancelPress();
        anchor.current = null;
        onSelectionChange(null);
    };

    return (
        <View
            ref={container}
            className="flex-row flex-wrap"
            style={{ paddingLeft: hangingIndent }}
            onLayout={() =>
                container.current?.measureInWindow((x, y) => {
                    origin.current = { x, y };
                })
            }
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={cancelPress}
            onTouchCancel={cancelPress}
            onStartShouldSetResponder={() => false}
            onMoveShouldSetResponder={() => anchor.current !== null}
            // Con una selección viva, NO se cede el gesto. Sin esto el swipe
            // de pasar página lo reclama a mitad del arrastre, el párrafo
            // recibe onResponderTerminate y la selección se borra sola: era
            // el bug de "marco una palabra y al avanzar se desmarca todo".
            onResponderTerminationRequest={() => anchor.current === null}
            onResponderMove={handleMove}
            onResponderRelease={handleRelease}
            onResponderTerminate={handleTerminate}
        >
            {words.map((word, index) => {
                // Salto a mano (LINE_BREAK_RULE): un elemento de ancho completo
                // fuerza el renglón nuevo en la fila que envuelve.
                const lineBreak = word.breaksLine ? (
                    <View key={`br-${index}`} style={{ width: '100%', height: 0 }} pointerEvents="none" />
                ) : null;
                const selected =
                    selection !== null &&
                    word.sourceStart >= selection.start &&
                    word.sourceEnd <= selection.end;
                const mark = styleAt(word.sourceStart);
                const glyph = glyphAt?.(word.sourceStart, word.sourceEnd) ?? null;
                // Un número de versículo: cifras sueltas, fuera de la referencia
                // (el «1» de «1 Juan 3:16» se lee: revisión adversarial) y
                // seguidas de una palabra que empieza el versículo con
                // mayúscula —«5 Y salió»—, no de «40 días».
                const isVerseNumber =
                    verseNumbers &&
                    !word.inReference &&
                    /^\d{1,3}$/.test(word.text) &&
                    /^[«"“¿¡(]*[A-ZÁÉÍÓÚÑÜ]/.test(words[index + 1]?.text ?? '');
                return [
                    lineBreak,
                    <View
                        key={index}
                        onLayout={(e) => {
                            rects.current.set(index, e.nativeEvent.layout);
                            reportLines();
                        }}
                        style={{
                            backgroundColor: selected
                                ? selectionColor
                                : (mark?.background ?? 'transparent'),
                            // Padding y no margen: el espacio entre palabras
                            // queda DENTRO del fondo, así el resaltado sale
                            // continuo en vez de entrecortado.
                            paddingRight: fontSize * 0.28,
                            // La primera palabra sale de la sangría: es lo que
                            // deja la primera línea afuera y el resto adentro.
                            // La primera palabra sale de la sangría, y también la
                            // de un renglón cortado a mano: empieza en el margen.
                            // Una continuación que arranca en un salto a mano también va al margen.
                            marginLeft:
                                (index === 0 && (!continued || !!units[0]?.lineBreak)) || word.breaksLine ? -hangingIndent : 0,
                        }}
                    >
                        <Text
                            onPress={(e) => {
                                const x = e.nativeEvent.pageX;
                                const action = wordTapAction(
                                    { citation: !!word.ordinals, reference: !!(word.reference && onPressReference) },
                                    x,
                                    screenWidth,
                                    live,
                                );
                                if (action === 'citation' && word.ordinals) onPressCitation(word.ordinals);
                                else if (action === 'reference' && word.reference && onPressReference) onPressReference(word.reference);
                                else onTapAt(x);
                            }}
                            suppressHighlighting
                            style={{
                                color: word.ordinals
                                    ? undefined
                                    : isVerseNumber
                                      ? (verseNumberColor ?? color)
                                      : word.reference
                                        ? (referenceColor ?? color)
                                        : color,
                                // El número de versículo se ve, pero no se lee en voz alta.
                                fontSize: isVerseNumber ? fontSize * 0.6 : fontSize,
                                lineHeight,
                                // La negrita y la cursiva del editor, por familia (no por clase).
                                ...(faceFamilies ? formattedFont(faceFamilies, word.format) : {}),
                                // El subrayado del editor convive con las marcas del pastor.
                                textDecorationLine: decorationOf(
                                    !!mark?.underline || (!!faceFamilies && !!word.format.underline),
                                    !!mark?.strike,
                                ),
                            }}
                            className={faceClass}
                        >
                            {word.text}
                        </Text>
                        {glyph ? (
                            <Text
                                pointerEvents="none"
                                accessible={false}
                                style={{
                                    position: 'absolute',
                                    left: 0,
                                    top: -fontSize * 0.42,
                                    fontSize: fontSize * 0.5,
                                    lineHeight: fontSize * 0.6,
                                    color: glyphColor ?? color,
                                }}
                            >
                                {glyph}
                            </Text>
                        ) : null}
                    </View>,
                ];
            })}
        </View>
    );
}
