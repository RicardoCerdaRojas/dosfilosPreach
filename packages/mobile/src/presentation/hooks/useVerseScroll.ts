import { useCallback, useLayoutEffect, useRef } from 'react';
import type { View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { focusScrollOffset, verseAtOffset } from '@/core/utils/verseFocus';

/** Aire sobre el versículo al llegar: un renglón del anterior a la vista. */
const FOCUS_MARGIN = 48;

/**
 * Llevar el capítulo hasta un versículo, y saber cuál se está leyendo.
 *
 * El lector no sabe dónde cae cada versículo hasta que se dibuja: al saltar a
 * otro capítulo, el pedido queda PENDIENTE y se cumple cuando el versículo
 * pedido se mide. En el mismo capítulo la posición ya se conoce y se va
 * directo.
 *
 * Las alturas se guardan en la escala de la tinta —ventana más desplazamiento
 * al medir— y se comparan con la de un marcador al principio del contenido:
 * así la cuenta no depende de dónde esté la pantalla dentro de la ventana (el
 * rail, la barra de estado).
 *
 * `currentKey` es el capítulo abierto. Una medición tardía del capítulo
 * anterior (`measureInWindow` responde después) se descarta en vez de pisar
 * las del nuevo, y un pedido de otro capítulo que no llegó a cumplirse (se
 * pasó de página enseguida) se olvida: si no, volver a ese capítulo más tarde
 * lo dispararía de sorpresa.
 */
export function useVerseScroll(
    scrollTo: (y: number, animated: boolean) => void,
    scrollY: SharedValue<number>,
    animated: boolean,
    currentKey: string,
) {
    const sentinel = useRef<View | null>(null);
    const positions = useRef<{ key: string; byVerse: Map<number, number> }>({ key: '', byVerse: new Map() });
    const pending = useRef<{ key: string; verse: number } | null>(null);
    /** El principio del contenido en la misma escala; se vuelve a medir con cada tanda de mediciones. */
    const contentTop = useRef<number | null>(null);
    const measuringTop = useRef(false);
    const current = useRef(currentKey);
    useLayoutEffect(() => {
        current.current = currentKey;
        if (pending.current && pending.current.key !== currentKey) pending.current = null;
    });

    const measureContentTop = useCallback(
        (then?: (top: number) => void) => {
            const marker = sentinel.current;
            if (!marker) return;
            marker.measureInWindow((_x, y) => {
                const top = y + scrollY.value;
                contentTop.current = top;
                then?.(top);
            });
        },
        [scrollY],
    );

    const scrollToTop = useCallback(
        (verseTop: number) => {
            // Un cuadro después: al cambiar de capítulo el lector sube al
            // principio en un efecto, y bajar antes de que corra sería en vano.
            requestAnimationFrame(() =>
                measureContentTop((top) => scrollTo(focusScrollOffset(verseTop, top, FOCUS_MARGIN), animated)),
            );
        },
        [animated, measureContentTop, scrollTo],
    );

    /** Cada medición de versículo del capítulo `key` (lo que ya recibe la tinta). */
    const remember = useCallback(
        (key: string, verse: number, windowY: number) => {
            if (key !== current.current) return;
            if (positions.current.key !== key) positions.current = { key, byVerse: new Map() };
            const top = windowY + scrollY.value;
            positions.current.byVerse.set(verse, top);
            if (!measuringTop.current) {
                measuringTop.current = true;
                requestAnimationFrame(() => {
                    measuringTop.current = false;
                    measureContentTop();
                });
            }
            const wanted = pending.current;
            if (wanted && wanted.key === key && wanted.verse === verse) {
                pending.current = null;
                scrollToTop(top);
            }
        },
        [measureContentTop, scrollToTop, scrollY],
    );

    /** Mostrar `verse` del capítulo `key`: ya, o en cuanto se mida. */
    const reveal = useCallback(
        (key: string, verse: number) => {
            const known = positions.current.key === key ? positions.current.byVerse.get(verse) : undefined;
            if (known !== undefined) {
                pending.current = null;
                scrollToTop(known);
            } else {
                pending.current = { key, verse };
            }
        },
        [scrollToTop],
    );

    /** El versículo que se está leyendo ahora en el capítulo abierto, o `null` arriba del todo. */
    const readingVerse = useCallback((): number | null => {
        const top = contentTop.current;
        if (top === null || positions.current.key !== current.current) return null;
        return verseAtOffset(positions.current.byVerse, top, scrollY.value, FOCUS_MARGIN);
    }, [scrollY]);

    /** Ref de función para el marcador del principio del contenido. */
    const attachContentTop = useCallback((node: View | null) => {
        sentinel.current = node;
    }, []);

    return { attachContentTop, remember, reveal, readingVerse };
}

/** La clave de un capítulo para las mediciones: el id ya distingue la versión. */
export const chapterKey = (bookId: string, chapter: number) => `${bookId}|${chapter}`;
