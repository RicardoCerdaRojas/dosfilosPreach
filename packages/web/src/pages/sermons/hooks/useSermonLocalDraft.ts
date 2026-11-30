import { useCallback, useEffect, useRef, useState } from 'react';
import { sermonEditableSnapshot, type SermonEditableSnapshot, type SermonEntity } from '@dosfilos/domain';
import type { SermonFormData } from '@/components/sermons/sermon-form';
import { hasUnsavedChanges, sermonFormValues, sermonFormValuesOf } from '@/components/sermons/sermonFormState';
import { SERMON_DRAFT_TAB, clearSermonDraft, loadSermonDraft, saveSermonDraft, type SermonLocalDraft } from '@/lib/sermonDraftStore';

/** Espera entre teclazos antes de escribir el borrador. */
export const SERMON_DRAFT_DEBOUNCE_MS = 600;

/**
 * El borrador local del editor: lo escribe mientras lo escrito difiere de lo
 * guardado, lo borra cuando ya no, y al abrir ofrece recuperarlo.
 *
 * Mientras la franja espera decisión, el editor queda quieto (`blocking`):
 * si el pastor escribiera ignorándola, «Recuperar» pisaría lo nuevo y el
 * borrador dejaría de escribirse (revisión adversarial).
 */
export function useSermonLocalDraft(uid: string | undefined, sermon: SermonEntity | null) {
    const [pendiente, setPendiente] = useState<SermonLocalDraft | null>(null);
    const [recuperado, setRecuperado] = useState<SermonFormData | null>(null);
    // Contra qué guardar lo recuperado: lo que había cuando se escribió.
    const [expectedRecuperado, setExpectedRecuperado] = useState<SermonEditableSnapshot | null>(null);
    const decidido = useRef(false);
    const revisado = useRef<string | null>(null);
    const ultimo = useRef<SermonFormData | null>(null);
    const timer = useRef<number | null>(null);
    // Lo guardado y lo abierto, para comparar y para el borrador.
    const guardado = useRef<SermonEntity | null>(null);
    const base = useRef<{ at: Date; snap: SermonEditableSnapshot } | null>(null);

    const fijarBase = (s: SermonEntity) => {
        guardado.current = s;
        base.current = { at: s.updatedAt, snap: sermonEditableSnapshot(s) };
    };

    // Al abrir: ¿hay un borrador distinto de lo guardado?
    useEffect(() => {
        if (!uid || !sermon || revisado.current === sermon.id) return;
        revisado.current = sermon.id;
        fijarBase(sermon);
        const d = loadSermonDraft(uid, sermon.id);
        if (d && hasUnsavedChanges(sermonFormValues(d.values), sermonFormValuesOf(sermon))) {
            setPendiente(d);
        } else {
            if (d) clearSermonDraft(uid, sermon.id);
            decidido.current = true;
        }
    }, [uid, sermon]);

    const escribir = useCallback(() => {
        timer.current = null;
        const u = ultimo.current;
        const g = guardado.current;
        if (!uid || !g || !u || !decidido.current || !base.current) return;
        if (hasUnsavedChanges(sermonFormValues(u), sermonFormValuesOf(g))) {
            saveSermonDraft(uid, g.id, u, base.current.at, Date.now(), { base: base.current.snap, tab: SERMON_DRAFT_TAB });
        } else {
            clearSermonDraft(uid, g.id, SERMON_DRAFT_TAB);
        }
    }, [uid]);

    const onValuesChange = useCallback(
        (values: SermonFormData) => {
            ultimo.current = values;
            if (timer.current !== null) window.clearTimeout(timer.current);
            timer.current = window.setTimeout(escribir, SERMON_DRAFT_DEBOUNCE_MS);
        },
        [escribir],
    );

    // Al cerrar u ocultar la pestaña, lo último se escribe ya (sin esperar la pausa).
    useEffect(() => {
        const ya = () => {
            if (timer.current !== null) {
                window.clearTimeout(timer.current);
                escribir();
            }
        };
        window.addEventListener('pagehide', ya);
        document.addEventListener('visibilitychange', ya);
        return () => {
            window.removeEventListener('pagehide', ya);
            document.removeEventListener('visibilitychange', ya);
            ya();
        };
    }, [escribir]);

    const recover = useCallback(() => {
        if (!pendiente) return;
        decidido.current = true;
        setRecuperado(pendiente.values);
        setExpectedRecuperado(pendiente.base ?? null);
        setPendiente(null);
    }, [pendiente]);

    const discard = useCallback(() => {
        if (uid && sermon) clearSermonDraft(uid, sermon.id);
        decidido.current = true;
        setPendiente(null);
    }, [uid, sermon]);

    /**
     * «Ver la otra versión»: lo mío se guarda YA y queda para recuperar. Su
     * base es la otra versión, que el pastor acaba de ver: recuperarlo y
     * guardar es elegir lo suyo a conciencia.
     */
    const stash = useCallback(
        (values: SermonFormData, actual: SermonEntity) => {
            if (!uid) return;
            if (timer.current !== null) window.clearTimeout(timer.current);
            timer.current = null;
            fijarBase(actual);
            decidido.current = false;
            saveSermonDraft(uid, actual.id, values, actual.updatedAt, Date.now(), { base: sermonEditableSnapshot(actual), tab: SERMON_DRAFT_TAB });
            setRecuperado(null);
            setExpectedRecuperado(null);
            setPendiente(loadSermonDraft(uid, actual.id));
        },
        [uid],
    );

    /**
     * Tras guardar bien. Si el pastor siguió escribiendo mientras se guardaba,
     * eso queda en el borrador; si no, se borra (revisión adversarial).
     */
    const onSaved = useCallback(
        (g: SermonEntity) => {
            if (timer.current !== null) window.clearTimeout(timer.current);
            timer.current = null;
            fijarBase(g);
            decidido.current = true;
            setPendiente(null);
            setRecuperado(null);
            setExpectedRecuperado(null);
            escribir();
        },
        [escribir],
    );

    return {
        /** Borrador que espera decisión; `changedSince` = el sermón se guardó en otro lado después. */
        pending: pendiente
            ? { savedAt: new Date(pendiente.savedAt), changedSince: !!sermon && sermon.updatedAt.getTime() > pendiente.baseUpdatedAt }
            : null,
        /** Mientras la franja espera decisión, no se edita. */
        blocking: !!pendiente,
        restored: recuperado,
        /** Contra qué guardar lo recuperado (null = lo guardado de siempre). */
        expected: expectedRecuperado,
        recover,
        discard,
        stash,
        onValuesChange,
        onSaved,
    };
}
