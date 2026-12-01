import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import type { Query } from 'firebase-admin/firestore';
import { appCheckCallableOptions } from '../config/appCheckOptions';

/**
 * Sermons dashboard — trimmed list read.
 *
 * A `sermons` doc carries `content`, the full `wizardProgress` (draft +
 * outline = generated prose), `citationManifest`, `studyDepthSnapshot`, and
 * `fidelityReport` — all heavy. The list (published + in-progress tabs) only
 * renders title/status/date/tags/category/series + a wizard-draft existence
 * check. The Firestore web SDK can't field-project, so `findByUserId` shipped
 * every full sermon to the browser to draw the list.
 *
 * This callable mirrors `findByUserId`'s query server-side (same
 * where/orderBy/limit → same existing indexes) and returns each sermon with
 * the heavy fields dropped. `wizardProgress` is reduced to `{ currentStep,
 * lastSaved }` so the list's "is this a wizard draft" check still works. The
 * full sermon loads via `getSermon` when one is opened.
 */

interface ListOptions {
    status?: string;
    category?: string;
    tags?: string[];
    orderBy?: string;
    order?: 'asc' | 'desc';
    limit?: number;
}

/** Lo que la lista lee de cada sermón (proyección; ver abajo). */
export const SUMMARY_FIELDS = [
    'userId', 'title', 'status', 'bibleReferences', 'tags', 'category',
    'createdAt', 'updatedAt', 'publishedAt', 'scheduledDate',
    'seriesId', 'projectId', 'sourceSermonId', 'sourceFacultySessionId', 'sourcePaperId',
    'versionOf', 'versionLabel', 'content', 'preachingHistory',
    'authorName', 'isShared', 'shareToken',
    'wizardProgress.currentStep', 'wizardProgress.passage', 'wizardProgress.lastSaved',
] as const;

function toMillis(value: any): number | undefined {
    if (value === null || value === undefined) return undefined;
    if (value instanceof Timestamp) return value.toMillis();
    if (value?.toDate) return value.toDate().getTime();
    if (typeof value === 'number') return value;
    return undefined;
}

export const getSermonsListSummary = onCall(
    { ...appCheckCallableOptions() },
    async (request): Promise<{ sermons: any[] }> => {
        if (!request.auth) {
            throw new HttpsError('unauthenticated', 'User must be authenticated');
        }
        const userId = request.auth.uid;
        const opts = (request.data ?? {}) as ListOptions;

        const db = getFirestore();
        let q: Query = db.collection('sermons').where('userId', '==', userId);
        if (opts.status) q = q.where('status', '==', opts.status);
        if (opts.category) q = q.where('category', '==', opts.category);
        if (opts.tags && opts.tags.length > 0) q = q.where('tags', 'array-contains-any', opts.tags);
        q = q.orderBy(opts.orderBy ?? 'createdAt', opts.order ?? 'desc');
        if (opts.limit && opts.limit > 0) q = q.limit(opts.limit);

        // Solo los campos que la lista usa (fase 6.3). Antes se leía el
        // documento ENTERO —el borrador del asistente, el manifiesto de citas,
        // el informe de fidelidad— para mandar un resumen. `content` y
        // `preachingHistory` se leen para sacar dos datos (hay texto; cuántas
        // veces y cuándo se predicó) y no se mandan.
        const snapshot = await q.select(...SUMMARY_FIELDS).get();

        const sermons = snapshot.docs.map((doc) => {
            const d = doc.data() as any;
            const wp = d.wizardProgress;
            return {
                id: doc.id,
                userId: d.userId,
                title: d.title ?? '',
                status: d.status,
                bibleReferences: Array.isArray(d.bibleReferences) ? d.bibleReferences : [],
                tags: Array.isArray(d.tags) ? d.tags : [],
                category: d.category,
                createdAt: toMillis(d.createdAt),
                updatedAt: toMillis(d.updatedAt),
                publishedAt: toMillis(d.publishedAt),
                scheduledDate: toMillis(d.scheduledDate),
                seriesId: d.seriesId,
                projectId: d.projectId,
                sourceSermonId: d.sourceSermonId,
                sourceFacultySessionId: d.sourceFacultySessionId,
                sourcePaperId: d.sourcePaperId,
                // Version grouping — the list nests versions under their root.
                versionOf: d.versionOf,
                versionLabel: d.versionLabel,
                // Whether the (heavy, stripped) content body is non-empty — lets
                // the list tell a finished sermon from an in-progress draft.
                hasContent: !!(typeof d.content === 'string' && d.content.trim()),
                // Dos ESCALARES del historial de predicación, no el historial.
                // La lista necesita saber si un sermón ya se predicó y cuándo
                // fue la última vez —para marcarlo y para elegir el próximo—
                // y traerse los registros enteros para eso sería cargar la
                // parte pesada por dos números.
                timesPreached: Array.isArray(d.preachingHistory) ? d.preachingHistory.length : 0,
                lastPreachedAt: Array.isArray(d.preachingHistory)
                    ? d.preachingHistory.reduce(
                          (latest: number | undefined, log: any) => {
                              const at = toMillis(log?.date);
                              return at && (!latest || at > latest) ? at : latest;
                          },
                          undefined as number | undefined,
                      )
                    : undefined,
                authorName: d.authorName,
                isShared: d.isShared,
                shareToken: d.shareToken,
                // Existence + step preserved for the list's wizard-draft check
                // and any progress label; the heavy draft/outline are dropped.
                wizardProgress: wp
                    ? {
                          currentStep: typeof wp.currentStep === 'number' ? wp.currentStep : 0,
                          passage: typeof wp.passage === 'string' ? wp.passage : '',
                          lastSaved: toMillis(wp.lastSaved),
                      }
                    : undefined,
                // Dropped on purpose (not read by the list): content,
                // citationManifest, fidelityReport, studyDepthSnapshot,
                // bibliography, preachingHistory (sólo sus dos escalares),
                // wizardProgress.draft/outline.
            };
        });

        return { sermons };
    },
);
