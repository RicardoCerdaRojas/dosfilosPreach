import { useCallback, useEffect, useRef, useState } from 'react';
import type { SermonEntity } from '@dosfilos/domain';
import type { SermonFormData } from '@/components/sermons/sermon-form';
import { hasUnsavedChanges, sermonFormValues } from '@/components/sermons/sermonFormState';
import { clearSermonDraft, loadSermonDraft, saveSermonDraft, type SermonLocalDraft } from '@/lib/sermonDraftStore';

/** Espera entre teclazos antes de escribir el borrador. */
export const SERMON_DRAFT_DEBOUNCE_MS = 600;

/**
 * El borrador local del editor: lo escribe mientras hay cambios, lo borra al
 * guardar, y al abrir ofrece recuperarlo si difiere de lo guardado.
 *
 * Mientras el pastor no decide (recuperar o descartar), no se toca: el
 * formulario recién montado dice «sin cambios» y lo borraría.
 */
export function useSermonLocalDraft(uid: string | undefined, sermon: SermonEntity | null) {
    const [pendiente, setPendiente] = useState<SermonLocalDraft | null>(null);
    const [recuperado, setRecuperado] = useState<SermonFormData | null>(null);
    const decidido = useRef(false);
    const revisado = useRef<string | null>(null);
    const ultimo = useRef<{ values: SermonFormData; dirty: boolean } | null>(null);
    const timer = useRef<number | null>(null);
    // El `updatedAt` del sermón cuando se abrió: contra eso se avisa si cambió después.
    const base = useRef<Date | null>(null);

    // Al abrir: ¿hay un borrador distinto de lo guardado?
    useEffect(() => {
        if (!uid || !sermon || revisado.current === sermon.id) return;
        revisado.current = sermon.id;
        base.current = sermon.updatedAt;
        const d = loadSermonDraft(uid, sermon.id);
        if (d && hasUnsavedChanges(sermonFormValues(d.values), sermonFormValues(sermon))) {
            setPendiente(d);
        } else {
            if (d) clearSermonDraft(uid, sermon.id);
            decidido.current = true;
        }
    }, [uid, sermon]);

    const escribir = useCallback(() => {
        timer.current = null;
        const u = ultimo.current;
        if (!uid || !sermon || !u || !decidido.current) return;
        if (u.dirty) saveSermonDraft(uid, sermon.id, u.values, base.current ?? sermon.updatedAt);
        else clearSermonDraft(uid, sermon.id);
    }, [uid, sermon]);

    const onValuesChange = useCallback(
        (values: SermonFormData, dirty: boolean) => {
            ultimo.current = { values, dirty };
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
        setPendiente(null);
    }, [pendiente]);

    const discard = useCallback(() => {
        if (uid && sermon) clearSermonDraft(uid, sermon.id);
        decidido.current = true;
        setPendiente(null);
    }, [uid, sermon]);

    /**
     * Guarda lo escrito YA y lo deja esperando decisión: el pastor pasa a ver
     * otra versión del sermón y lo suyo se ofrece para recuperar.
     */
    const stash = useCallback(
        (values: SermonFormData, baseUpdatedAt: Date) => {
            if (!uid || !sermon) return;
            if (timer.current !== null) window.clearTimeout(timer.current);
            timer.current = null;
            decidido.current = false;
            base.current = baseUpdatedAt;
            saveSermonDraft(uid, sermon.id, values, baseUpdatedAt);
            setRecuperado(null);
            setPendiente(loadSermonDraft(uid, sermon.id));
        },
        [uid, sermon],
    );

    /** Tras guardar bien: lo escrito ya está en el servidor. */
    const onSaved = useCallback(
        (guardado: SermonEntity) => {
            if (timer.current !== null) window.clearTimeout(timer.current);
            timer.current = null;
            base.current = guardado.updatedAt;
            // Lo recuperado ya está guardado: otro remontaje del formulario no
            // debe volver a mostrarlo.
            setRecuperado(null);
            if (uid) clearSermonDraft(uid, guardado.id);
        },
        [uid],
    );

    return {
        /** Borrador que espera decisión; `changedSince` = el sermón se guardó en otro lado después. */
        pending: pendiente
            ? { savedAt: new Date(pendiente.savedAt), changedSince: !!sermon && sermon.updatedAt.getTime() > pendiente.baseUpdatedAt }
            : null,
        restored: recuperado,
        recover,
        discard,
        stash,
        onValuesChange,
        onSaved,
    };
}
