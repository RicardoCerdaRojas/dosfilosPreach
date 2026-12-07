import { useMemo, useState } from 'react';

import { passageLookup } from '@/data/repositories/bible/BibleVersionFactory';
import { resolvePassage, type PassageRequest, type PassageTarget } from '@/core/utils/biblePassage';
import { focusInChapter, type VerseFocus } from '@/core/utils/verseFocus';

/**
 * Dónde está el lector y cómo se mueve: el libro y el capítulo abiertos, y
 * el pasaje al que se llegó (destacado hasta el próximo toque).
 *
 * `beforeMove` corre ANTES de cambiar de capítulo: el lector sube al
 * principio ahí, no después —si se subía después, los versículos nuevos
 * podían medirse con el desplazamiento viejo y la tinta quedar corrida.
 */
export function useBibleNavigation(
    versionId: string,
    initial: { bookId: string; chapter: number },
    beforeMove: () => void,
) {
    const [bookId, setBookId] = useState(initial.bookId);
    const [chapter, setChapter] = useState(initial.chapter);
    const [focus, setFocus] = useState<VerseFocus | null>(null);

    const lookup = useMemo(() => passageLookup(versionId), [versionId]);

    const moveTo = (nextBook: string, nextChapter: number) => {
        if (nextBook === bookId && nextChapter === chapter) return;
        beforeMove();
        setBookId(nextBook);
        setChapter(nextChapter);
    };

    /** Abre un pasaje ya traducido a esta versión (el selector, la búsqueda). */
    const openTarget = (target: PassageTarget) => {
        moveTo(target.bookId, target.chapter);
        setFocus(
            target.verse !== undefined
                ? { bookId: target.bookId, chapter: target.chapter, start: target.verse, end: target.endVerse ?? target.verse }
                : null,
        );
    };

    /** Abre un pedido en el vocabulario común (cita, marca, Inicio). `null` si no existe aquí. */
    const openRequest = (request: PassageRequest): PassageTarget | null => {
        const target = resolvePassage(request, lookup);
        if (target) openTarget(target);
        return target;
    };

    /** Pasar de capítulo con las flechas, dentro del libro. */
    const goChapter = (delta: number) => {
        const next = chapter + delta;
        if (next < 1 || next > lookup.chapterCount(bookId)) return;
        moveTo(bookId, next);
        setFocus(null);
    };

    return {
        bookId,
        /** Sólo para traducir el libro al cambiar de versión. */
        setBookId,
        chapter,
        lookup,
        focus: focusInChapter(focus, bookId, chapter),
        clearFocus: () => setFocus(null),
        openTarget,
        openRequest,
        goChapter,
    };
}
