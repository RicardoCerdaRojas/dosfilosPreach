import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { sermonMarksService, type SermonMark } from '@dosfilos/application';
import {
    buildAnnotationAnchor,
    extractSectionsWithBody,
    locateRenderedSelection,
    markIsSafe,
    overlappingMark,
    rehomeAnnotations,
    type HighlightColor,
    type MarkStyle,
} from '@dosfilos/domain';
import { useFirebase } from '@/context/firebase-context';

/** Lo seleccionado en pantalla, con la sección donde está y lo que se ve alrededor. */
export interface ScreenSelection {
    text: string;
    range: Range;
    sectionSlug: string;
    before: string;
    after: string;
}

const CONTEXTO = 40;

/**
 * La sección y el contexto visible de una selección dentro del manuscrito.
 * La sección es la del último `h2[data-section-slug]` anterior; sin ninguno,
 * el preámbulo. El contexto sale del bloque (párrafo, cita, ítem) que la
 * contiene.
 */
export function describeSelection(range: Range, root: HTMLElement): ScreenSelection | null {
    const text = range.toString().trim();
    if (!text || !root.contains(range.commonAncestorContainer)) return null;
    let sectionSlug = 'preambulo';
    for (const h of Array.from(root.querySelectorAll<HTMLElement>('[data-section-slug]'))) {
        if (h.compareDocumentPosition(range.startContainer) & Node.DOCUMENT_POSITION_FOLLOWING) sectionSlug = h.dataset.sectionSlug!;
    }
    const nodo = range.commonAncestorContainer;
    const bloque = (nodo.nodeType === Node.ELEMENT_NODE ? (nodo as Element) : nodo.parentElement)?.closest('p, li, blockquote, h2, h3, h4, td') ?? root;
    const todo = bloque.textContent ?? '';
    // La posición REAL de la selección en el bloque (no la primera aparición
    // del texto: con «Dios es amor… Dios es amor» se marcaba la primera).
    const hasta = document.createRange();
    hasta.setStart(bloque, 0);
    hasta.setEnd(range.startContainer, range.startOffset);
    const crudo = range.toString();
    const inicio = hasta.toString().length + (crudo.length - crudo.trimStart().length);
    const before = todo.slice(Math.max(0, inicio - CONTEXTO), inicio);
    const after = todo.slice(inicio + text.length, inicio + text.length + CONTEXTO);
    return { text, range, sectionSlug, before, after };
}

interface LegacyHighlight {
    text: string;
    contextBefore?: string;
    contextAfter?: string;
    color?: string;
    style?: string;
}

const COLORES: readonly HighlightColor[] = ['yellow', 'green', 'blue', 'pink'];

/**
 * Los resaltados del púlpito en la CUENTA (fase 5.4, D4): los mismos que la
 * tablet, en `sermons/{id}/annotations`. Antes vivían en el navegador
 * (`localStorage`) con otro formato. Al abrir un sermón que todavía tiene
 * resaltados viejos en este navegador, se suben una vez y se borran de aquí.
 */
export function useSermonMarks(sermonId: string | undefined, content: string, rootRef: React.RefObject<HTMLElement>) {
    const { t } = useTranslation('sermonDetail');
    const { user } = useFirebase();
    const qc = useQueryClient();
    const clave = ['sermon', 'marks', sermonId];
    const query = useQuery({
        queryKey: clave,
        queryFn: () => sermonMarksService.listMarks(sermonId!),
        enabled: !!sermonId,
        staleTime: 30_000,
    });
    // Una marca cuyo movimiento ya no existe (título renombrado, sermón que se
    // dividió en movimientos) se muestra donde está su texto; no se reescribe.
    const marks = useMemo(() => rehomeAnnotations(query.data ?? [], extractSectionsWithBody(content)), [query.data, content]);
    const [selection, setSelection] = useState<ScreenSelection | null>(null);

    // Lo seleccionado dentro del manuscrito (mouse, toque y teclado).
    useEffect(() => {
        let espera: ReturnType<typeof setTimeout>;
        const leer = () => {
            clearTimeout(espera);
            espera = setTimeout(() => {
                const sel = window.getSelection();
                const root = rootRef.current;
                if (!sel || sel.rangeCount === 0 || !root || !sel.toString().trim()) {
                    setSelection(null);
                    return;
                }
                setSelection(describeSelection(sel.getRangeAt(0), root));
            }, 100);
        };
        document.addEventListener('mouseup', leer);
        document.addEventListener('touchend', leer);
        document.addEventListener('selectionchange', leer);
        return () => {
            clearTimeout(espera);
            document.removeEventListener('mouseup', leer);
            document.removeEventListener('touchend', leer);
            document.removeEventListener('selectionchange', leer);
        };
    }, [rootRef]);

    const anchorFor = useCallback(
        (sel: Pick<ScreenSelection, 'text' | 'sectionSlug' | 'before' | 'after'>) => {
            const seccion = extractSectionsWithBody(content).find((s) => s.slug === sel.sectionSlug);
            if (!seccion) return null;
            const r = locateRenderedSelection(seccion.body, sel.text, { before: sel.before, after: sel.after });
            if (!r || !markIsSafe(seccion.body, r.start, r.end)) return null;
            return buildAnnotationAnchor(seccion.slug, seccion.body, r.start, r.end);
        },
        [content],
    );

    const addMark = useCallback(
        async (color: HighlightColor | undefined, style: MarkStyle = 'highlight') => {
            if (!sermonId || !user || !selection) return;
            const anchor = anchorFor(selection);
            window.getSelection()?.removeAllRanges();
            setSelection(null);
            if (!anchor) {
                toast.error(t('marks.cannotMark'));
                return;
            }
            const nuevoColor = color ?? 'yellow';
            // Encima de una marca que ya está, se le cambia el color (como la
            // tablet): una marca superpuesta no se dibuja (revisión).
            const seccion = extractSectionsWithBody(content).find((s) => s.slug === anchor.sectionSlug);
            const encima = seccion ? overlappingMark(seccion.body, anchor.sectionSlug, anchor.offset, anchor.offset + anchor.length, marks) : null;
            try {
                if (encima) {
                    await sermonMarksService.updateMark(sermonId, encima.id, nuevoColor, style);
                    qc.setQueryData<SermonMark[]>(clave, (l) => (l ?? []).map((m) => (m.id === encima.id ? { ...m, color: nuevoColor, style } : m)));
                    return;
                }
                const nueva = await sermonMarksService.addMark(sermonId, user.uid, anchor, nuevoColor, style);
                qc.setQueryData<SermonMark[]>(clave, (l) => [...(l ?? []), nueva]);
            } catch {
                toast.error(t('marks.failed'));
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `clave` se arma de `sermonId`.
        [sermonId, user, selection, anchorFor, content, marks, qc, t],
    );

    const removeMark = useCallback(
        async (id: string, { undo = true }: { undo?: boolean } = {}) => {
            if (!sermonId || !user) return;
            const antes = qc.getQueryData<SermonMark[]>(clave) ?? [];
            // Solo marcas de la cuenta: un `<mark data-annotation-id>` pegado en
            // el texto no puede borrar otro documento (p. ej. la tinta, `main`).
            const quitada = antes.find((m) => m.id === id);
            if (!quitada) return;
            qc.setQueryData<SermonMark[]>(clave, antes.filter((m) => m.id !== id));
            try {
                await sermonMarksService.removeMark(sermonId, id);
            } catch {
                qc.setQueryData<SermonMark[]>(clave, antes);
                toast.error(t('marks.failed'));
                return;
            }
            if (!undo) return;
            const { id: _id, color, style, ...anchor } = quitada;
            toast(t('marks.removed'), {
                action: {
                    label: t('marks.undo'),
                    onClick: () => {
                        void sermonMarksService
                            .addMark(sermonId, user.uid, anchor, color, style)
                            .then((vuelta) => qc.setQueryData<SermonMark[]>(['sermon', 'marks', sermonId], (l) => [...(l ?? []), vuelta]))
                            .catch(() => toast.error(t('marks.failed')));
                    },
                },
            });
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `clave` se arma de `sermonId`.
        [sermonId, user, qc, t],
    );

    const clearAll = useCallback(async () => {
        for (const m of marks) await removeMark(m.id, { undo: false });
    }, [marks, removeMark]);

    // Los resaltados viejos de ESTE navegador, una vez: se suben y se borran de aquí.
    const migrado = useRef(false);
    useEffect(() => {
        if (!sermonId || !user || !content || !query.isSuccess || migrado.current) return;
        migrado.current = true;
        const claveVieja = `sermon-${sermonId}-highlights`;
        let viejos: LegacyHighlight[] = [];
        try {
            viejos = JSON.parse(window.localStorage.getItem(claveVieja) ?? '[]');
        } catch {
            return;
        }
        if (!Array.isArray(viejos) || viejos.length === 0) return;
        void (async () => {
            let subidos = 0;
            // Los que no se ubican (el texto cambió) se quedan aquí: nada del pastor se pierde.
            const quedan: LegacyHighlight[] = [];
            const pendientes = [...viejos];
            const guarda = () => {
                try {
                    const resto = [...quedan, ...pendientes];
                    if (resto.length) window.localStorage.setItem(claveVieja, JSON.stringify(resto));
                    else window.localStorage.removeItem(claveVieja);
                } catch {
                    /* */
                }
            };
            while (pendientes.length) {
                const v = pendientes[0]!;
                const anchor = extractSectionsWithBody(content)
                    .map((s) => anchorFor({ text: v.text, sectionSlug: s.slug, before: v.contextBefore ?? '', after: v.contextAfter ?? '' }))
                    .find(Boolean);
                if (!anchor) {
                    quedan.push(pendientes.shift()!);
                    guarda();
                    continue;
                }
                const color = COLORES.includes(v.color as HighlightColor) ? (v.color as HighlightColor) : 'yellow';
                const style: MarkStyle = v.style === 'underline' ? 'underline' : 'highlight';
                try {
                    const nueva = await sermonMarksService.addMark(sermonId, user.uid, anchor, color, style);
                    qc.setQueryData<SermonMark[]>(['sermon', 'marks', sermonId], (l) => [...(l ?? []), nueva]);
                    subidos += 1;
                } catch {
                    return; // Sin red: lo que falta queda guardado aquí y se intenta la próxima vez.
                }
                // Se quita de aquí apenas se sube: cerrar la pestaña a mitad no lo duplica.
                pendientes.shift();
                guarda();
            }
            if (subidos > 0) toast.success(t('marks.migrated', { count: subidos }));
            if (quedan.length > 0) toast.info(t('marks.notMigrated', { count: quedan.length }));
        })();
    }, [sermonId, user, content, query.isSuccess, anchorFor, qc, t]);

    return { marks, selection, addMark, removeMark, clearAll, loading: query.isLoading };
}
