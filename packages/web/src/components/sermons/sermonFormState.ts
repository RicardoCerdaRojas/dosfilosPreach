import { sermonPrintAuthor } from '@dosfilos/domain';
/**
 * El estado del formulario del sermón, sin React: qué valores muestra y si
 * hay algo sin guardar. Separado para probarlo sin montar el editor.
 */

export type SermonFormStatus = 'working' | 'draft' | 'published' | 'archived';

/** Lo que el formulario tiene en pantalla. Vacío es `''`, no `undefined`. */
export interface SermonFormValues {
    title: string;
    category: string;
    content: string;
    bibleReferences: string[];
    tags: string[];
    authorName: string;
    status: SermonFormStatus;
}

export interface SermonFormSource {
    title?: string | null;
    category?: string | null;
    content?: string | null;
    bibleReferences?: readonly string[] | null;
    tags?: readonly string[] | null;
    authorName?: string | null;
    status?: SermonFormStatus | null;
}

/**
 * Los enlaces bíblicos que el asistente viejo dejaba en el texto
 * (`[📖 Juan 3:16](#bible-…)`, con las barras que agrega el editor) se
 * guardan como texto plano: dentro del editor ensuciaban el manuscrito.
 */
export function cleanEditorContent(raw: string): string {
    return raw.replace(/\\*\[(.*?)\\*\]\\*\(#bible-[^)]+\\*\)/gi, (_, inner: string) =>
        inner.replace(/📖\s*/g, '').replace(/\\/g, '').trim(),
    );
}

export function sermonFormValues(src: SermonFormSource | undefined): SermonFormValues {
    return {
        title: src?.title ?? '',
        category: src?.category ?? '',
        content: cleanEditorContent(src?.content ?? ''),
        bibleReferences: [...(src?.bibleReferences ?? [])],
        tags: [...(src?.tags ?? [])],
        authorName: src?.authorName ?? '',
        status: src?.status ?? 'draft',
    };
}

const igualesListas = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** ¿Hay algo distinto de lo guardado? Espacios al final del texto no cuentan. */
export function hasUnsavedChanges(actual: SermonFormValues, guardado: SermonFormValues): boolean {
    return (
        actual.title !== guardado.title
        || actual.category !== guardado.category
        || actual.content.trimEnd() !== guardado.content.trimEnd()
        || !igualesListas(actual.bibleReferences, guardado.bibleReferences)
        || !igualesListas(actual.tags, guardado.tags)
        || actual.authorName !== guardado.authorName
        || actual.status !== guardado.status
    );
}

/**
 * Lo que el editor muestra de un sermón guardado: el autor de relleno
 * «Pastor» se ve vacío. Es la misma forma que arma la página de edición; el
 * borrador local se compara contra esto (si no, un borrador idéntico se
 * ofrecía por el «Pastor»).
 */
export function sermonFormValuesOf(sermon: SermonFormSource): SermonFormValues {
    return sermonFormValues({ ...sermon, authorName: sermonPrintAuthor(sermon.authorName ?? undefined) ?? '' });
}
