import { useMemo, useState } from 'react';

import { BibleVersionFactory, passageLookup } from '@/data/repositories/bible/BibleVersionFactory';
import { resolvePassage, type PassageRequest, type PassageTarget } from '@/core/utils/biblePassage';
import { adjacentChapter, peekJump, popJump, recordJump, type VisitedPassage } from '@/core/utils/bibleNavigation';
import { focusInChapter, type VerseFocus } from '@/core/utils/verseFocus';

/**
 * Dónde está el lector y cómo se mueve: el libro y el capítulo abiertos, el
 * pasaje al que se llegó (destacado hasta el próximo toque) y el historial
 * «atrás» de los saltos.
 *
 * El historial vive en memoria, a propósito: es la miga de pan de esta
 * sesión de estudio, no un registro. Lo que sí persiste es la última
 * posición (`lastRead`), que el lector ya guardaba.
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
    const [history, setHistory] = useState<VisitedPassage[]>([]);

    const repo = BibleVersionFactory.getByVersion(versionId);
    const lookup = useMemo(() => passageLookup(versionId), [versionId]);
    const books = repo.getBooks();

    const moveTo = (nextBook: string, nextChapter: number) => {
        if (nextBook === bookId && nextChapter === chapter) return;
        beforeMove();
        setBookId(nextBook);
        setChapter(nextChapter);
    };

    /** Un lugar de ESTA versión en el vocabulario común, para el historial. */
    const visited = (id: string, ch: number): VisitedPassage => ({ book: repo.getCanonicalBookId(id), chapter: ch });

    /**
     * Abre un pasaje ya traducido a esta versión (el selector, la búsqueda).
     * Es un salto: se anota de dónde se salió, con el versículo que se estaba
     * leyendo (`reading`) para que «atrás» devuelva ahí y no al principio.
     */
    const openTarget = (target: PassageTarget, reading: number | null = null) => {
        const from = { ...visited(bookId, chapter), ...(reading !== null ? { verse: reading } : {}) };
        setHistory((stack) => recordJump(stack, from, visited(target.bookId, target.chapter)));
        moveTo(target.bookId, target.chapter);
        setFocus(
            target.verse !== undefined
                ? { bookId: target.bookId, chapter: target.chapter, start: target.verse, end: target.endVerse ?? target.verse }
                : null,
        );
    };

    /** Abre un pedido en el vocabulario común (cita, marca, Inicio). `null` si no existe aquí. */
    const openRequest = (request: PassageRequest, reading: number | null = null): PassageTarget | null => {
        const target = resolvePassage(request, lookup);
        if (target) openTarget(target, reading);
        return target;
    };

    /** El capítulo vecino, cruzando libros. Pasar de página no es un salto: no se anota. */
    const neighbor = (delta: 1 | -1) => adjacentChapter(books, bookId, chapter, delta);
    const step = (delta: 1 | -1) => {
        const next = neighbor(delta);
        if (!next) return;
        moveTo(next.bookId, next.chapter);
        setFocus(null);
    };

    /**
     * «Atrás»: al lugar de antes del último salto. Devuelve a dónde se fue,
     * con el versículo que se leía, para que el lector lo lleve a la vista.
     */
    const here = visited(bookId, chapter);
    const previous = peekJump(history, here);
    const previousBookId = previous ? repo.getBookIdForCanonical(previous.book) : null;
    const back = (): { bookId: string; chapter: number; verse?: number } | null => {
        const { entry, rest } = popJump(history, here);
        setHistory(rest);
        if (!entry) return null;
        const id = repo.getBookIdForCanonical(entry.book);
        if (!id) return null;
        moveTo(id, entry.chapter);
        setFocus(null);
        return { bookId: id, chapter: entry.chapter, ...(entry.verse !== undefined ? { verse: entry.verse } : {}) };
    };

    const nameOf = (id: string) => books.find((b) => b.id === id)?.name ?? id;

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
        step,
        /** Vecinos con nombre, para rotular las flechas («Juan 4»). */
        previousChapter: (() => {
            const p = neighbor(-1);
            return p ? { ...p, bookName: nameOf(p.bookId) } : null;
        })(),
        nextChapter: (() => {
            const n = neighbor(1);
            return n ? { ...n, bookName: nameOf(n.bookId) } : null;
        })(),
        /** A dónde lleva «atrás», o `null` si no hay historial. */
        backTo:
            previous && previousBookId
                ? { bookId: previousBookId, chapter: previous.chapter, verse: previous.verse, bookName: nameOf(previousBookId) }
                : null,
        back,
    };
}
