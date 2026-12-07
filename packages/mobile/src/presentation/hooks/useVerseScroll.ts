import { useCallback, useRef } from 'react';
import type { View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { focusScrollOffset } from '@/core/utils/verseFocus';

/** Aire sobre el versículo al llegar: un renglón del anterior a la vista. */
const FOCUS_MARGIN = 48;

/**
 * Llevar el capítulo hasta un versículo.
 *
 * El lector no sabe dónde cae cada versículo hasta que se dibuja: al saltar a
 * otro capítulo, el pedido queda PENDIENTE y se cumple cuando el versículo
 * pedido se mide. En el mismo capítulo la posición ya se conoce y se va
 * directo.
 *
 * Las alturas se guardan en la escala de la tinta —ventana más desplazamiento
 * al medir— y se comparan con la de un marcador al principio del contenido,
 * medido en el momento: así la cuenta no depende de dónde esté la pantalla
 * dentro de la ventana (el rail, la barra de estado).
 */
export function useVerseScroll(
    scrollTo: (y: number, animated: boolean) => void,
    scrollY: SharedValue<number>,
    animated: boolean,
) {
    const sentinel = useRef<View | null>(null);
    const positions = useRef<{ key: string; byVerse: Map<number, number> }>({ key: '', byVerse: new Map() });
    const pending = useRef<{ key: string; verse: number } | null>(null);

    const scrollToTop = useCallback(
        (verseTop: number) => {
            // Un cuadro después: al cambiar de capítulo el lector sube al
            // principio en un efecto, y bajar antes de que corra sería en vano.
            requestAnimationFrame(() => {
                const marker = sentinel.current;
                if (!marker) return;
                marker.measureInWindow((_x, y) => {
                    const offset = focusScrollOffset(verseTop, y + scrollY.value, FOCUS_MARGIN);
                    scrollTo(offset, animated);
                });
            });
        },
        [animated, scrollTo, scrollY],
    );

    /** Cada medición de versículo del capítulo `key` (lo que ya recibe la tinta). */
    const remember = useCallback(
        (key: string, verse: number, windowY: number) => {
            if (positions.current.key !== key) positions.current = { key, byVerse: new Map() };
            const top = windowY + scrollY.value;
            positions.current.byVerse.set(verse, top);
            const wanted = pending.current;
            if (wanted && wanted.key === key && wanted.verse === verse) {
                pending.current = null;
                scrollToTop(top);
            }
        },
        [scrollToTop, scrollY],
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

    /** Ref de función para el marcador del principio del contenido. */
    const attachContentTop = useCallback((node: View | null) => {
        sentinel.current = node;
    }, []);

    return { attachContentTop, remember, reveal };
}

/** La clave de un capítulo para las mediciones: el id ya distingue la versión. */
export const chapterKey = (bookId: string, chapter: number) => `${bookId}|${chapter}`;
