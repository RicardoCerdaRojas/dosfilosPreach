/**
 * Borrador local del editor del sermón (fase 1): lo escrito y no guardado
 * queda en este navegador, por usuario y sermón. Cubre lo que el aviso al
 * salir no alcanza (la flecha «atrás» del navegador, un cierre forzado, la
 * batería). Si el almacenamiento falla (modo privado, lleno), no pasa nada:
 * el editor sigue igual que antes.
 */

import type { SermonFormData } from '@/components/sermons/sermon-form';

export interface SermonLocalDraft {
    values: SermonFormData;
    /** Cuándo se escribió el borrador. */
    savedAt: number;
    /** `updatedAt` del sermón cuando se empezó a editar: si el sermón cambió después, se avisa. */
    baseUpdatedAt: number;
}

const PREFIJO = 'dosfilos:sermon-draft:v1';
/** Un borrador de hace más de un mes ya no se ofrece. */
export const SERMON_DRAFT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const clave = (uid: string, sermonId: string) => `${PREFIJO}:${uid}:${sermonId}`;

function almacen(): Storage | null {
    try {
        return typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
        return null;
    }
}

const esTexto = (v: unknown): v is string => typeof v === 'string';
const esListaDeTextos = (v: unknown): v is string[] => Array.isArray(v) && v.every(esTexto);
const ESTADOS = new Set(['working', 'draft', 'published', 'archived']);

function esValores(v: unknown): v is SermonFormData {
    const o = v as Record<string, unknown> | null;
    return !!o
        && esTexto(o.title) && esTexto(o.content)
        && esListaDeTextos(o.bibleReferences) && esListaDeTextos(o.tags)
        && (o.category == null || esTexto(o.category))
        && (o.authorName == null || esTexto(o.authorName))
        && ESTADOS.has(o.status as string);
}

export function saveSermonDraft(uid: string, sermonId: string, values: SermonFormData, baseUpdatedAt: Date, now = Date.now()): void {
    const draft: SermonLocalDraft = { values, savedAt: now, baseUpdatedAt: baseUpdatedAt.getTime() };
    try {
        almacen()?.setItem(clave(uid, sermonId), JSON.stringify(draft));
    } catch {
        // Lleno o bloqueado: sin borrador local.
    }
}

export function loadSermonDraft(uid: string, sermonId: string, now = Date.now()): SermonLocalDraft | null {
    try {
        const raw = almacen()?.getItem(clave(uid, sermonId));
        if (!raw) return null;
        const d = JSON.parse(raw) as Partial<SermonLocalDraft>;
        if (!esValores(d.values) || typeof d.savedAt !== 'number' || typeof d.baseUpdatedAt !== 'number') {
            clearSermonDraft(uid, sermonId);
            return null;
        }
        if (now - d.savedAt > SERMON_DRAFT_MAX_AGE_MS) {
            clearSermonDraft(uid, sermonId);
            return null;
        }
        return d as SermonLocalDraft;
    } catch {
        return null;
    }
}

export function clearSermonDraft(uid: string, sermonId: string): void {
    try {
        almacen()?.removeItem(clave(uid, sermonId));
    } catch {
        // Nada que hacer.
    }
}
