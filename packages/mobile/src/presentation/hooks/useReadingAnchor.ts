import { useLayoutEffect, useRef } from 'react';
import type { PageFragment } from '@dosfilos/domain';

import { pageForOffset, pageStartOffset, type AnchorBlock } from '@/core/utils/readingAnchor';

interface Options {
    /**
     * Hay páginas a la vista (no continuo, bosquejo ni Lectura). Fuera de
     * ellas el ancla se olvida: al volver se entra donde la pantalla diga, no
     * donde se leía antes de salir (revisión adversarial).
     */
    paged: boolean;
    /** Las páginas ya se midieron. */
    ready: boolean;
    /** Todo lo que repagina: letra, colometría, ancho, alto útil… */
    layoutKey: string;
    /** El movimiento a la vista: el ancla no cruza de movimiento. */
    slug: string | null;
    pages: readonly (readonly PageFragment[])[];
    blocks: readonly AnchorBlock[];
    pageIndex: number;
    safePageIndex: number;
    setPageIndex: (page: number) => void;
    /** Se saltó a otra página por repaginar. */
    onJump?: () => void;
}

/**
 * El lugar de lectura como TEXTO (lote «Domingo seguro», `readingAnchor`).
 * Cuando el pastor pasa de página se anota dónde empieza la página; cuando
 * algo repagina (rotar, cambiar la letra, el tablero), se vuelve a la página
 * que contiene ese punto. El ancla no se rehace al volver: así rotar ida y
 * vuelta no corre el lugar una página por vez.
 */
export function useReadingAnchor({ paged, ready, layoutKey, slug, pages, blocks, pageIndex, safePageIndex, setPageIndex, onJump }: Options) {
    const anchor = useRef<{ key: string; slug: string; offset: number; page: number } | null>(null);
    // Corre en cada pintada a propósito (los bloques son nuevos en cada una).
    // No hay bucle: solo cambia de página cuando el ancla cambió de clave, y
    // antes anota la clave nueva. De layout: el salto se hace antes de pintar
    // la página equivocada (un refresco de más en tinta electrónica).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useLayoutEffect(() => {
        if (!paged) {
            anchor.current = null;
            return;
        }
        if (!ready || !pages.length || !slug) return;
        const kept = anchor.current;
        if (kept && kept.slug === slug) {
            if (kept.key !== layoutKey) {
                const target = pageForOffset(pages, blocks, kept.offset);
                anchor.current = { ...kept, key: layoutKey, page: target };
                if (target !== pageIndex) {
                    setPageIndex(target);
                    onJump?.();
                }
                return;
            }
            if (kept.page === safePageIndex) return;
        }
        const offset = pageStartOffset(pages[safePageIndex], blocks);
        if (offset !== null) anchor.current = { key: layoutKey, slug, offset, page: safePageIndex };
    });
}
