import type { PageFragment } from '@dosfilos/domain';

/**
 * El lugar de lectura como TEXTO, no como número de página (lote «Domingo
 * seguro»). Rotar la tablet o cambiar la letra repagina el movimiento; antes
 * se conservaba el número de página y el pastor caía en otro párrafo, a veces
 * en otro punto del sermón. Ahora se recuerda dónde empieza la página que se
 * leía (su primera oración, en el cuerpo crudo) y, repaginado, se vuelve a la
 * página que contiene ese punto.
 */

/** Lo mínimo de un bloque: dónde empieza cada oración en el cuerpo crudo. */
export interface AnchorBlock {
    units: readonly { sourceStart: number }[];
}

/** Dónde empieza una página: la primera oración de su primer fragmento con texto. */
export function pageStartOffset(page: readonly PageFragment[] | undefined, blocks: readonly AnchorBlock[]): number | null {
    for (const fragment of page ?? []) {
        const unit = blocks[fragment.block]?.units[fragment.from];
        if (unit) return unit.sourceStart;
    }
    return null;
}

/**
 * La página que contiene el punto `offset`: la última que empieza en él o
 * antes. Si el punto queda antes de todo (no debería), la primera.
 */
export function pageForOffset(pages: readonly (readonly PageFragment[])[], blocks: readonly AnchorBlock[], offset: number): number {
    let found = 0;
    pages.forEach((page, index) => {
        const start = pageStartOffset(page, blocks);
        if (start !== null && start <= offset) found = index;
    });
    return found;
}
