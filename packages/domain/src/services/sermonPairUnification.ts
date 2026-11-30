/**
 * Unificar un borrador del asistente con sus copias publicadas (fase 2.2,
 * D2; regla aprobada por el fundador el 2026-11-30: «unificar sin perder»).
 *
 * Antes de la fase 2 el asistente publicaba una COPIA aparte (`sourceSermonId`
 * apunta al borrador). Desde la fase 2 se publica el mismo sermón, y los pares
 * viejos se unifican así:
 *
 *  - Queda UN sermón: el BORRADOR. Conserva su id, así que los planes de serie
 *    (`draftId`), el estudio (`wizardProgress`), los chats del asistente y el
 *    historial de contenido siguen donde están.
 *  - Recibe de la ÚLTIMA copia lo que el pastor vivió después de publicar: el
 *    texto, el título, pasajes, etiquetas, autor, la fecha programada, el
 *    historial de predicación (sumado al suyo), el enlace compartido, el
 *    registro de autoría y el estado (publicado, o archivado si la copia lo
 *    estaba). Las anotaciones de la copia se mudan al borrador.
 *  - Si el borrador tenía OTRO texto, ese texto no se pierde: queda como
 *    versión archivada (`versionOf` = el borrador), con sus anotaciones.
 *  - Las copias viejas quedan como versiones archivadas del borrador.
 *  - La última copia, ya absorbida, se borra (el script guarda respaldo).
 *
 * Esta función solo PLANEA, sobre datos planos; el script de migración
 * escribe. Los casos que no sabe resolver sin perder algo los devuelve en
 * `blockers` y el script no los toca.
 */

export interface PairSermonDoc {
    id: string;
    /** El documento tal como está, con las fechas ya convertidas a `Date`. */
    data: Record<string, any>;
    /** Cuántos documentos tiene su subcolección `annotations`. */
    annotations: number;
}

export interface SermonPairPlan {
    draftId: string;
    /** Campos que se escriben en el borrador (merge). */
    survivorSet: Record<string, unknown>;
    /** Campos que se borran del borrador (rutas con punto). */
    survivorDelete: string[];
    /** De qué copia se mudan las anotaciones al borrador, si alguna. */
    annotationsFromCopy: string | null;
    /** Versión archivada nueva con el texto propio del borrador (si difería). */
    preservedDraft: { id: string; data: Record<string, unknown>; takesDraftAnnotations: boolean } | null;
    /** Copias viejas que pasan a ser versiones archivadas. */
    archivedCopies: { id: string; set: Record<string, unknown>; delete: string[] }[];
    /** La última copia, absorbida por el borrador: se borra con su subcolección. */
    deleteCopyId: string;
    /** Por qué no se puede aplicar sin perder algo. Con alguno, no se aplica. */
    blockers: string[];
}

/** Firestore no acepta `undefined` (lo encontró la prueba en el emulador). */
const sinIndefinidos = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const norm = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '');
const ms = (d: unknown) => (d instanceof Date ? d.getTime() : 0);
const dia = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : 's/f');

export const UNIFY_PRESERVED_LABEL = (fecha: string) => `Texto del estudio antes de unificar (${fecha})`;
export const UNIFY_OLD_COPY_LABEL = (fecha: string) => `Publicación anterior (${fecha})`;

export function planSermonPairUnification(
    draft: PairSermonDoc,
    copies: readonly PairSermonDoc[],
    opts: { now: Date; newId: () => string },
): SermonPairPlan {
    if (copies.length === 0) throw new Error(`El borrador ${draft.id} no tiene copias`);
    const blockers: string[] = [];
    const ordenadas = [...copies].sort((a, b) => ms(b.data.createdAt) - ms(a.data.createdAt));
    const ultima = ordenadas[0]!;
    const viejas = ordenadas.slice(1);
    const D = draft.data;
    const L = ultima.data;

    if (D.userId !== L.userId) blockers.push('la copia es de otro usuario');
    if (!norm(L.content)) blockers.push('la última copia no tiene texto');
    if (D.isShared && L.isShared && D.shareToken !== L.shareToken) {
        blockers.push('el borrador y la copia están compartidos con enlaces distintos');
    }

    // Solo el TEXTO cuenta. Un título distinto con el mismo texto no crea una
    // versión: el título del borrador del asistente suele ser el pasaje, que
    // ya queda en `bibleReferences` y en `wizardProgress.passage`.
    const textoDistinto = !!norm(D.content) && norm(D.content) !== norm(L.content);
    // Las anotaciones del borrador marcan SU texto: van con él a la versión
    // archivada. Si el texto es el mismo y los dos tienen anotaciones, no hay
    // forma de quedarse con las dos en un mismo sermón.
    if (draft.annotations > 0 && ultima.annotations > 0 && !textoDistinto) {
        blockers.push('el borrador y la copia tienen anotaciones sobre el mismo texto');
    }

    // Las versiones apuntan a la RAÍZ (agrupación plana, como «Nueva versión»).
    const raiz: string = D.versionOf ?? draft.id;
    const historial = [...(D.preachingHistory ?? []), ...(L.preachingHistory ?? [])];
    const compartida = L.isShared ? { isShared: true, shareToken: L.shareToken } : {};
    const wp = D.wizardProgress ? { ...D.wizardProgress } : undefined;

    const survivorSet: Record<string, unknown> = {
        title: L.title,
        content: L.content,
        bibleReferences: L.bibleReferences ?? D.bibleReferences ?? [],
        tags: L.tags ?? D.tags ?? [],
        authorName: L.authorName ?? D.authorName,
        // Publicado si ALGUNA copia sigue publicada (revisión adversarial: una
        // última copia archivada con otra vieja publicada lo escondía); si no,
        // archivado si la última lo está; si no, borrador (la despublicaron).
        status: ordenadas.some((c) => c.data.status === 'published') ? 'published' : L.status === 'archived' ? 'archived' : 'draft',
        publishedAt: L.publishedAt ?? L.createdAt ?? opts.now,
        preachingHistory: historial,
        updatedAt: opts.now,
        ...compartida,
    };
    if (L.category ?? D.category) survivorSet.category = L.category ?? D.category;
    if (L.scheduledDate ?? D.scheduledDate) survivorSet.scheduledDate = L.scheduledDate ?? D.scheduledDate;
    if (L.seriesId ?? D.seriesId) survivorSet.seriesId = L.seriesId ?? D.seriesId;
    // Lo que el pastor vinculó en la copia (proyecto, estudio, sesión del
    // tutor) no se pierde: la copia manda, el borrador completa.
    for (const k of ['projectId', 'sourcePaperId', 'tutorSessionId'] as const) {
        if (L[k] ?? D[k]) survivorSet[k] = L[k] ?? D[k];
    }
    for (const k of ['authorshipSnapshot', 'bibliography', 'citationManifest'] as const) {
        if (L[k] ?? D[k]) survivorSet[k] = L[k] ?? D[k];
    }
    if (wp) {
        survivorSet['wizardProgress.lastPublishedAt'] = wp.lastPublishedAt ?? L.createdAt ?? opts.now;
    }
    const survivorDelete = wp ? ['wizardProgress.publishedCopyId', 'wizardProgress.renderedFingerprint'] : [];

    const preservedDraft = textoDistinto
        ? {
              id: opts.newId(),
              takesDraftAnnotations: draft.annotations > 0,
              data: sinIndefinidos({
                  userId: D.userId,
                  title: norm(D.title) ? String(D.title).slice(0, 200) : String(L.title),
                  content: D.content,
                  bibleReferences: D.bibleReferences ?? [],
                  tags: D.tags ?? [],
                  ...(D.category ? { category: D.category } : {}),
                  status: 'archived',
                  authorName: D.authorName ?? null,
                  isShared: false,
                  shareToken: null,
                  preachingHistory: [],
                  seriesId: null,
                  scheduledDate: null,
                  ...(D.projectId ? { projectId: D.projectId } : {}),
                  versionOf: raiz,
                  versionLabel: UNIFY_PRESERVED_LABEL(dia(opts.now)),
                  createdAt: D.updatedAt ?? opts.now,
                  updatedAt: opts.now,
              }),
          }
        : null;

    const archivedCopies = viejas.map((c) => ({
        id: c.id,
        set: {
            status: 'archived',
            versionOf: raiz,
            versionLabel: UNIFY_OLD_COPY_LABEL(dia(c.data.createdAt)),
            updatedAt: opts.now,
        } as Record<string, unknown>,
        delete: ['sourceSermonId'],
    }));

    return {
        draftId: draft.id,
        survivorSet: sinIndefinidos(survivorSet),
        survivorDelete,
        annotationsFromCopy: ultima.annotations > 0 ? ultima.id : null,
        preservedDraft,
        archivedCopies,
        deleteCopyId: ultima.id,
        blockers,
    };
}
