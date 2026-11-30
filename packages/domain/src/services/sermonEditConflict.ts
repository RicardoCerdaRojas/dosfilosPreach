/**
 * Conflicto al guardar desde el editor (fase 1 del módulo de sermones).
 *
 * El editor guardaba lo que había cargado al abrir: con el sermón abierto en
 * dos pestañas o en el computador y la tablet, ganaba el último en guardar,
 * sin aviso, y si en el otro lado se había publicado, este lo devolvía a
 * «borrador». Ahora el editor manda lo que tenía al abrir (`expected`) y, si
 * en el servidor alguno de esos campos ya es otro, no se guarda: se pregunta.
 *
 * Solo cuentan los campos que el editor escribe. Que el panel del tutor
 * guarde su sesión o que se registre una predicación no es conflicto.
 *
 * Fusión a tres vías (revisión adversarial): lo abierto (`expected`), lo del
 * servidor y lo mío. Solo se ENVÍA lo que yo cambié frente a lo abierto; hay
 * conflicto solo si el mismo campo cambió en los dos lados. Así, publicar en
 * la tablet y corregir el texto aquí no choca, y «Guardar lo mío igual» no
 * despublica ni pisa un título que yo no toqué.
 */
import { AUTHOR_PLACEHOLDER } from '../drafting/sermonPrint';

export const SERMON_EDITABLE_FIELDS = ['title', 'content', 'bibleReferences', 'tags', 'category', 'authorName', 'status'] as const;
export type SermonEditableField = (typeof SERMON_EDITABLE_FIELDS)[number];

export interface SermonEditableSnapshot {
    title: string;
    content: string;
    bibleReferences: readonly string[];
    tags: readonly string[];
    category?: string | null;
    authorName?: string | null;
    status: string;
}

export function sermonEditableSnapshot(s: SermonEditableSnapshot): SermonEditableSnapshot {
    return {
        title: s.title,
        content: s.content,
        bibleReferences: [...s.bibleReferences],
        tags: [...s.tags],
        category: s.category ?? null,
        authorName: s.authorName ?? null,
        status: s.status,
    };
}

const normal = (k: SermonEditableField, v: unknown): unknown =>
    v === undefined || v === '' || (k === 'authorName' && v === AUTHOR_PLACEHOLDER)
        ? null
        : Array.isArray(v)
          ? JSON.stringify(v)
          : v;

/** Los campos del editor en que `a` y `b` difieren (vacío, null, undefined y el autor de relleno son lo mismo). */
export function sermonEditConflicts(a: Partial<SermonEditableSnapshot>, b: Partial<SermonEditableSnapshot>): SermonEditableField[] {
    return SERMON_EDITABLE_FIELDS.filter((k) => normal(k, a[k]) !== normal(k, b[k]));
}

/**
 * Fusión a tres vías: qué campos mandar (los que yo cambié frente a lo
 * abierto) y cuáles chocan (los que además cambiaron en el servidor a otra cosa).
 */
export function mergeSermonEdit(
    expected: SermonEditableSnapshot,
    server: SermonEditableSnapshot,
    mine: Partial<SermonEditableSnapshot>,
): { changed: SermonEditableField[]; conflicts: SermonEditableField[] } {
    const changed = sermonEditConflicts(mine, expected).filter((k) => k in mine);
    const enServidor = new Set(sermonEditConflicts(server, expected));
    const conflicts = changed.filter((k) => enServidor.has(k) && sermonEditConflicts({ [k]: mine[k] }, { [k]: server[k] }).length > 0);
    return { changed, conflicts };
}

export class SermonEditConflictError extends Error {
    constructor(
        public readonly fields: SermonEditableField[],
        /** El sermón como está ahora en el servidor. */
        public readonly current: unknown,
    ) {
        super('El sermón cambió en otro lugar desde que lo abriste');
        this.name = 'SermonEditConflictError';
        Object.setPrototypeOf(this, SermonEditConflictError.prototype);
    }
}

/** Firestore rechaza documentos de más de 1 MiB; el mensaje crudo no le dice nada al pastor. */
export function isDocumentTooLargeError(error: unknown): boolean {
    const m = String((error as { message?: unknown })?.message ?? '');
    return /exceeds the maximum allowed size|maximum.*size.*1,?048,?5\d\d|too large/i.test(m);
}
