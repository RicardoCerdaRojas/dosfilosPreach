import type { Sermon } from '../entities/Sermon';

export type SermonStatus = Sermon['status'];

/**
 * Lo que el pastor puede hacer con el estado de un sermón. Es la ÚNICA tabla
 * de transiciones: el editor, el menú y el servicio la consultan (fase 2 del
 * módulo de sermones, 2026-11-30).
 *
 * Antes el selector del editor escribía cualquier estado directo: de publicado
 * a borrador o a archivado sin pasar por nada, y «Desarchivar» no existía
 * como acción.
 *
 *  - `publish`: borrador → publicado. Pasa por las revisiones (posturas
 *    contrarias y citas); por eso NO es un cambio de estado cualquiera y el
 *    servicio lo hace solo con `publishSermon`.
 *  - `unpublish`: publicado → borrador («Volver a borrador»).
 *  - `archive`: borrador o publicado → archivado.
 *  - `unarchive`: archivado → publicado si ya se había publicado alguna vez
 *    (tiene `publishedAt`), si no → borrador. Archivar un sermón predicado y
 *    traerlo de vuelta no debe obligar a pasar otra vez por las revisiones.
 *
 * `working` es el estado de fábrica de un borrador del asistente que la lista
 * no muestra; para las transiciones vale lo mismo que `draft`.
 */
export type SermonStatusAction = 'publish' | 'unpublish' | 'archive' | 'unarchive';

const ACCIONES: Record<SermonStatus, readonly SermonStatusAction[]> = {
    working: ['publish', 'archive'],
    draft: ['publish', 'archive'],
    published: ['unpublish', 'archive'],
    archived: ['unarchive'],
};

/** Las acciones de estado que se ofrecen para un sermón en `status`. */
export function sermonStatusActions(status: SermonStatus): readonly SermonStatusAction[] {
    return ACCIONES[status] ?? [];
}

export class InvalidSermonStatusTransitionError extends Error {
    constructor(
        public readonly from: SermonStatus,
        public readonly action: SermonStatusAction,
    ) {
        super(`No se puede ${action} un sermón en estado ${from}`);
        this.name = 'InvalidSermonStatusTransitionError';
    }
}

/** El estado al que lleva `action` desde `sermon`, o error si la tabla no la permite. */
export function sermonStatusAfter(
    sermon: Pick<Sermon, 'status' | 'publishedAt'>,
    action: SermonStatusAction,
): SermonStatus {
    if (!sermonStatusActions(sermon.status).includes(action)) {
        throw new InvalidSermonStatusTransitionError(sermon.status, action);
    }
    switch (action) {
        case 'publish':
            return 'published';
        case 'unpublish':
            return 'draft';
        case 'archive':
            return 'archived';
        case 'unarchive':
            return sermon.publishedAt ? 'published' : 'draft';
    }
}

/**
 * La acción que lleva de `from` a `to`, si la tabla la permite. La usa el
 * editor, que todavía elige el estado en un selector: elegir un estado es
 * pedir esta acción, y si no hay ninguna el selector no lo ofrece.
 */
export function sermonStatusActionTo(
    sermon: Pick<Sermon, 'status' | 'publishedAt'>,
    to: SermonStatus,
): SermonStatusAction | null {
    for (const a of sermonStatusActions(sermon.status)) {
        if (sermonStatusAfter(sermon, a) === to) return a;
    }
    return null;
}
