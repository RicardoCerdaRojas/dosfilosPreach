import { sermonStatusActions, type SermonStatus, type SermonStatusAction } from '@dosfilos/domain';

/**
 * El menú de un sermón: el MISMO en la tarjeta, la fila y el detalle
 * (fase 2.4 del módulo de sermones). Antes cada pantalla tenía el suyo: la
 * lista no podía publicar ni archivar, el detalle ofrecía «Archivar» solo si
 * estaba publicado, «Desarchivar» no existía en ninguna, y la misma acción se
 * llamaba «Crear nueva versión…», «Duplicar…» o «Nueva versión».
 *
 * Cada pantalla dice qué puede hacer (las acciones con manejador); el orden,
 * los grupos y qué estado permite qué los decide esta función.
 */
export type SermonMenuItemId =
    | 'preach'
    | 'edit'
    | SermonStatusAction
    | 'newVersion'
    | 'linkProject'
    | 'linkPlan'
    | 'logPreaching'
    | 'history'
    | 'share'
    | 'viewPublic'
    | 'exportPdf'
    | 'exportDocx'
    | 'delete';

/** Grupos, en orden; entre grupos va un separador. */
const GRUPOS: SermonMenuItemId[][] = [
    ['preach', 'edit'],
    ['publish', 'unpublish', 'archive', 'unarchive'],
    ['newVersion', 'linkProject', 'linkPlan'],
    ['logPreaching', 'history'],
    ['share', 'viewPublic', 'exportPdf', 'exportDocx'],
    ['delete'],
];

const ESTADO = new Set<SermonMenuItemId>(['publish', 'unpublish', 'archive', 'unarchive']);

export function sermonMenuGroups(
    sermon: { status: SermonStatus; isShared?: boolean | undefined },
    available: ReadonlySet<SermonMenuItemId>,
): SermonMenuItemId[][] {
    const permitidas = new Set<SermonMenuItemId>(sermonStatusActions(sermon.status));
    return GRUPOS.map((g) =>
        g.filter((id) => {
            if (!available.has(id)) return false;
            if (ESTADO.has(id)) return permitidas.has(id);
            if (id === 'viewPublic') return !!sermon.isShared;
            return true;
        }),
    ).filter((g) => g.length > 0);
}
