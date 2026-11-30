/**
 * Borrador local del editor del sermón (fase 1): lo escrito y no guardado
 * queda en este navegador, por usuario y sermón. Cubre lo que el aviso al
 * salir no alcanza (la flecha «atrás» del navegador, un cierre forzado, la
 * batería). Si el almacenamiento falla (modo privado, lleno), no pasa nada:
 * el editor sigue igual que antes.
 */

import type { SermonFormData } from '@/components/sermons/sermon-form';
import type { SermonEditableSnapshot } from '@dosfilos/domain';

export interface SermonLocalDraft {
    values: SermonFormData;
    /** Cuándo se escribió el borrador. */
    savedAt: number;
    /** `updatedAt` del sermón cuando se empezó a editar: si el sermón cambió después, se avisa. */
    baseUpdatedAt: number;
    /**
     * Lo que había al abrir. Al recuperar, se guarda contra ESTO: si el sermón
     * cambió después en otro lado, el guardado lo detecta como conflicto en vez
     * de pisarlo (revisión adversarial).
     */
    base?: SermonEditableSnapshot;
    /** Qué pestaña lo escribió: guardar en otra pestaña no borra el borrador de esta. */
    tab?: string;
}

/** Esta pestaña. */
export const SERMON_DRAFT_TAB = Math.random().toString(36).slice(2, 10);

/** Como mucho tantos borradores por navegador: los más viejos se van (cada uno puede pesar casi 1 MB). */
export const SERMON_DRAFT_MAX_COUNT = 20;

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

export function saveSermonDraft(
    uid: string,
    sermonId: string,
    values: SermonFormData,
    baseUpdatedAt: Date,
    now = Date.now(),
    extra: { base?: SermonEditableSnapshot; tab?: string } = {},
): void {
    const draft: SermonLocalDraft = { values, savedAt: now, baseUpdatedAt: baseUpdatedAt.getTime(), tab: extra.tab ?? SERMON_DRAFT_TAB, ...(extra.base ? { base: extra.base } : {}) };
    const st = almacen();
    if (!st) return;
    try {
        st.setItem(clave(uid, sermonId), JSON.stringify(draft));
    } catch {
        // Lleno o bloqueado: sin borrador local.
        return;
    }
    podar(st);
}

/** Deja los SERMON_DRAFT_MAX_COUNT más nuevos. */
function podar(st: Storage): void {
    try {
        const todos: Array<{ k: string; t: number }> = [];
        for (let i = 0; i < st.length; i++) {
            const k = st.key(i);
            if (!k?.startsWith(PREFIJO + ':')) continue;
            const t = Number((JSON.parse(st.getItem(k) ?? '{}') as { savedAt?: unknown }).savedAt) || 0;
            todos.push({ k, t });
        }
        todos.sort((a, b) => b.t - a.t).slice(SERMON_DRAFT_MAX_COUNT).forEach(({ k }) => st.removeItem(k));
    } catch {
        // Nada que hacer.
    }
}

/** Al cerrar sesión: en un computador compartido, lo escrito no queda para el siguiente. */
export function clearAllSermonDrafts(): void {
    const st = almacen();
    if (!st) return;
    try {
        const claves: string[] = [];
        for (let i = 0; i < st.length; i++) {
            const k = st.key(i);
            if (k?.startsWith(PREFIJO + ':')) claves.push(k);
        }
        claves.forEach((k) => st.removeItem(k));
    } catch {
        // Nada que hacer.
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

/**
 * Borra el borrador. Con `onlyTab`, solo si lo escribió esa pestaña: guardar
 * en la pestaña A no debe borrar lo que la pestaña B tiene sin guardar.
 */
export function clearSermonDraft(uid: string, sermonId: string, onlyTab?: string): void {
    try {
        const st = almacen();
        if (!st) return;
        if (onlyTab) {
            const raw = st.getItem(clave(uid, sermonId));
            const tab = raw ? (JSON.parse(raw) as { tab?: unknown }).tab : undefined;
            if (tab && tab !== onlyTab) return;
        }
        st.removeItem(clave(uid, sermonId));
    } catch {
        // Nada que hacer.
    }
}
