import { porRevisar, sinEtiquetar, type Confession, type ProgresoDeSecciones } from '@dosfilos/domain';

/** Filtros del catálogo de confesiones; «Sin etiquetar» y «Por revisar» usan el avance contado en el servidor. */
export type FiltroDelCatalogo = 'all' | 'sectioned' | 'reference' | 'untagged' | 'pendingReview';
export const FILTROS_DEL_CATALOGO: readonly FiltroDelCatalogo[] = ['all', 'sectioned', 'reference', 'untagged', 'pendingReview'];

export function pasaFiltroDelCatalogo(
    c: Confession,
    p: ProgresoDeSecciones | undefined,
    filtro: FiltroDelCatalogo,
): boolean {
    switch (filtro) {
        case 'all':
            return true;
        case 'sectioned':
        case 'reference':
            return c.sectionType === filtro;
        case 'untagged':
            return !!p && sinEtiquetar(p) > 0;
        case 'pendingReview':
            return !!p && porRevisar(p) > 0;
    }
}
