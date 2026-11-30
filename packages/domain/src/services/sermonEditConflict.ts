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
 */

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

const normal = (v: unknown): unknown => (v === undefined || v === '' ? null : Array.isArray(v) ? JSON.stringify(v) : v);

/** Los campos del editor que cambiaron en el servidor desde que se abrió. */
export function sermonEditConflicts(server: SermonEditableSnapshot, expected: SermonEditableSnapshot): SermonEditableField[] {
    return SERMON_EDITABLE_FIELDS.filter((k) => normal(server[k]) !== normal(expected[k]));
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
