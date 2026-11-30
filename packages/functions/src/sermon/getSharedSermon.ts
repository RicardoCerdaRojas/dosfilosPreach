import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

/**
 * El sermón compartido por enlace, para cualquiera, CON o SIN cuenta
 * (decisión del fundador, 2026-11-30: el enlace también sirve para mostrar la
 * plataforma).
 *
 * Antes la página pública leía Firestore directo, y para eso la regla dejaba
 * leer y LISTAR todo sermón con `isShared == true` al que tuviera sesión, con
 * el documento entero (estudio, notas del historial, informes). El enlace no
 * protegía nada. Ahora la regla solo deja leer al dueño, y esta función
 * entrega SOLO lo que se ve en la página pública.
 */

export interface SharedSermonPayload {
    id: string;
    title: string;
    content: string;
    bibleReferences: string[];
    tags: string[];
    category?: string;
    authorName?: string;
    createdAt: number;
    publishedAt?: number;
}

/** Un token de `crypto.randomUUID()`; cualquier otra cosa no se busca. */
export const SHARE_TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toMillis(value: unknown): number | undefined {
    if (value instanceof Timestamp) return value.toMillis();
    if (value && typeof (value as { toDate?: unknown }).toDate === 'function') return (value as { toDate(): Date }).toDate().getTime();
    if (typeof value === 'number') return value;
    return undefined;
}

const textos = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** Lo único que sale del documento. Lo demás (estudio, historial, informes, uid) se queda. */
export function sharedSermonPayload(id: string, d: Record<string, unknown>): SharedSermonPayload {
    const out: SharedSermonPayload = {
        id,
        title: typeof d.title === 'string' ? d.title : '',
        content: typeof d.content === 'string' ? d.content : '',
        bibleReferences: textos(d.bibleReferences),
        tags: textos(d.tags),
        createdAt: toMillis(d.createdAt) ?? 0,
    };
    if (typeof d.category === 'string' && d.category) out.category = d.category;
    if (typeof d.authorName === 'string' && d.authorName) out.authorName = d.authorName;
    const publicado = toMillis(d.publishedAt);
    if (publicado !== undefined) out.publishedAt = publicado;
    return out;
}

/*
 * SIN App Check, a propósito: el enlace lo abre gente sin cuenta, y en
 * navegadores que bloquean reCAPTCHA (Brave, bloqueadores, navegadores dentro
 * de apps) el callable fallaba. Solo LEE, exige un token UUID que no se puede
 * adivinar y devuelve lo mismo que la página muestra.
 */
export const getSharedSermon = onCall(
    { enforceAppCheck: false, maxInstances: 5 },
    async (request): Promise<{ sermon: SharedSermonPayload | null }> => {
        const token = (request.data as { token?: unknown } | undefined)?.token;
        if (typeof token !== 'string' || !SHARE_TOKEN_RE.test(token)) {
            throw new HttpsError('invalid-argument', 'Enlace inválido');
        }
        const snap = await getFirestore()
            .collection('sermons')
            .where('shareToken', '==', token)
            .where('isShared', '==', true)
            .limit(1)
            .get();
        const doc = snap.docs[0];
        return { sermon: doc ? sharedSermonPayload(doc.id, doc.data()) : null };
    },
);
