import { useState, useEffect, useCallback, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SermonEntity, FindOptions, SermonEditConflictError, type PublishOverrideInput, type SermonEditableSnapshot, type SermonStatusAction } from '@dosfilos/domain';
import { useTranslation } from 'react-i18next';
import { sermonService, facultyService, seriesService } from '@dosfilos/application';
import { useFirebase } from '@/context/firebase-context';
import { toast } from 'sonner';
import { parseLocalDate } from '@/lib/dateUtils';

/**
 * La lista de sermones del usuario, en la caché de React Query.
 *
 * Antes era un `useState` que volvía a pedir TODA la lista cada vez que una
 * página se montaba: volver al escritorio del proyecto desde un estudio lo
 * dejaba en esqueleto hasta que llegaba (medido por el fundador: ~5 s). La
 * clave `['sermons', uid, …]` es la que ya invalidan otros hooks
 * (`useExegesisPapers`), que hasta ahora no surtía efecto.
 */
export function useSermons(options?: FindOptions, { silent = false }: { silent?: boolean } = {}) {
    const { user } = useFirebase();
    const query = useQuery({
        queryKey: ['sermons', user?.uid, options ?? null],
        // Lectura recortada: la lista solo necesita los campos del resumen;
        // el sermón entero se carga en su página.
        queryFn: () => sermonService.getUserSermonSummaries(user!.uid, options),
        enabled: !!user,
        staleTime: 60_000,
    });

    const error = query.error ? (query.error as Error).message : null;
    useEffect(() => {
        // `silent`: quien la usa de apoyo (el detalle, para las versiones) no
        // muestra el error de una lista que no es lo que el pastor abrió.
        if (error && !silent) toast.error(error);
    }, [error, silent]);

    const refetch = useCallback(async () => {
        await query.refetch();
    }, [query]);

    return {
        sermons: (query.data ?? []) as SermonEntity[],
        // Sin usuario todavía no hay nada que esperar; con datos en caché, no se muestra carga.
        loading: !!user && query.isLoading,
        error,
        refetch,
    };
}

/**
 * Marca vieja la lista de sermones. Toda acción que cambia un sermón la llama:
 * antes solo publicar y duplicar lo hacían, y tras borrar o archivar desde el
 * detalle la lista mostraba el sermón viejo hasta 60 s (revisión 2026-11-30).
 */
export function useInvalidateSermonList() {
    const queryClient = useQueryClient();
    // La lista y cada sermón abierto: después de guardar, publicar o archivar,
    // volver al detalle no puede mostrar lo de antes (fase 2.3).
    return useCallback(
        () => Promise.all([
            queryClient.invalidateQueries({ queryKey: ['sermons'] }),
            queryClient.invalidateQueries({ queryKey: ['sermon'] }),
        ]),
        [queryClient],
    );
}

/**
 * Un sermón, en la caché de React Query (fase 2.3): el detalle, el editor y
 * la predicación lo leen con la MISMA clave `['sermon', id]`. Ir del detalle a
 * predicar ya no vuelve a pedirlo con la pantalla en blanco: muestra lo que
 * hay y lo relee por detrás.
 *
 * `fresh`: el EDITOR no arranca con lo de la caché. Su formulario se monta una
 * vez con lo leído y mide «sin guardar» y los conflictos contra eso; si
 * arrancara con una copia vieja y llegara la nueva después, el siguiente
 * guardado se compararía contra lo viejo. Espera la lectura de este montaje.
 *
 * Releer (`mutate`) no vuelve a «cargando» (antes el detalle se desmontaba
 * entero al compartir; fundador, 2026-11-30).
 */
export function useSermon(id: string | undefined, opts: { fresh?: boolean } = {}) {
    const query = useQuery({
        queryKey: ['sermon', id],
        queryFn: () => sermonService.getSermon(id!),
        enabled: !!id,
        staleTime: 0,
        refetchOnMount: 'always',
        refetchOnWindowFocus: false,
        retry: false,
    });
    const avisado = useRef<unknown>(null);
    useEffect(() => {
        if (query.error && avisado.current !== query.error) {
            avisado.current = query.error;
            console.error('[useSermon] Error loading sermon:', query.error);
            toast.error((query.error as Error).message);
        }
    }, [query.error]);
    const { refetch } = query;
    const mutate = useCallback(async () => { await refetch(); }, [refetch]);
    const loading = !!id && (opts.fresh ? !query.isFetchedAfterMount : query.isPending);
    return {
        sermon: loading && opts.fresh ? null : (query.data ?? null),
        loading,
        error: query.error ? (query.error as Error).message : null,
        /** Ya llegó la lectura de ESTE montaje (no solo la copia de la caché). */
        fresh: query.isFetchedAfterMount,
        mutate,
    };
}

export function useCreateSermon() {
    const { user } = useFirebase();
    const [loading, setLoading] = useState(false);
    const invalidarLista = useInvalidateSermonList();

    const createSermon = async (data: {
        title: string;
        content: string;
        bibleReferences?: string[];
        tags?: string[];
        category?: string;
        status?: 'working' | 'draft' | 'published' | 'archived';
        sourceFacultySessionId?: string;
    }) => {
        if (!user) throw new Error('Usuario no autenticado');

        setLoading(true);
        try {
            const sermon = await sermonService.createSermon({
                ...data,
                userId: user.uid,
                authorName: user.displayName || 'Pastor',
            });
            void invalidarLista();
            toast.success('Sermón creado exitosamente');
            return sermon;
        } catch (err: any) {
            toast.error(err.message);
            throw err;
        } finally {
            setLoading(false);
        }
    };

    return { createSermon, loading };
}

export function useUpdateSermon() {
    const [loading, setLoading] = useState(false);
    const invalidarLista = useInvalidateSermonList();

    const updateSermon = async (
        id: string,
        data: Partial<{
            title: string;
            content: string;
            bibleReferences: string[];
            tags: string[];
            /** `null` vacía el campo. */
            category: string | null;
            authorName: string | null;
            status: 'working' | 'draft' | 'published' | 'archived';
        }>,
        opts?: { expected?: SermonEditableSnapshot; force?: boolean },
    ) => {
        setLoading(true);
        try {
            const sermon = await sermonService.updateSermon(id, data, opts);
            void invalidarLista();
            toast.success('Sermón actualizado exitosamente');
            return sermon;
        } catch (err: any) {
            // El conflicto lo resuelve quien llama (pregunta al pastor), no un toast.
            if (!(err instanceof SermonEditConflictError)) toast.error(err.message);
            throw err;
        } finally {
            setLoading(false);
        }
    };

    return { updateSermon, loading };
}

export function useDeleteSermon() {
    const { user } = useFirebase();
    const [loading, setLoading] = useState(false);
    const invalidarLista = useInvalidateSermonList();

    const deleteSermon = async (id: string) => {
        setLoading(true);
        try {
            await sermonService.deleteSermon(id);
            void invalidarLista();
            // Sermon is canonical, but any Faculty Extraction that
            // linked back via externalRef now points at a missing
            // doc. Null the externalRef on those Extractions so the
            // resource library falls back to inline preview instead
            // of trying to navigate to a deleted sermon. The
            // Extraction itself survives — the user keeps the
            // markdown snapshot. Fire-and-forget so a slow orphan
            // pass doesn't block the success toast.
            if (user?.uid) {
                facultyService.orphanExtractionsBySermon
                    .execute(user.uid, id)
                    .catch(err => console.error('[useDeleteSermon] orphan failed', err));
            }
            toast.success('Sermón eliminado exitosamente');
        } catch (err: any) {
            toast.error(err.message);
            throw err;
        } finally {
            setLoading(false);
        }
    };

    return { deleteSermon, loading };
}

export function usePublishSermon() {
    const [loading, setLoading] = useState(false);

    // Toasts are owned by the caller (e.g. `useSermonPublishGate`) so the
    // fidelity gate flow can distinguish a `FidelityGateError` (open the
    // confrontation modal) from a real failure (Phase 3 PR 2). The override
    // is forwarded to the service, which enforces the gate + persists audit.
    const publishSermon = async (id: string, override?: PublishOverrideInput) => {
        setLoading(true);
        try {
            return await sermonService.publishSermon(id, override);
        } finally {
            setLoading(false);
        }
    };

    return { publishSermon, loading };
}

export function useArchiveSermon() {
    const { run, loading } = useSermonStatusAction();
    const archiveSermon = (id: string) => run(id, 'archive');
    return { archiveSermon, loading };
}

/**
 * Volver a borrador, archivar o desarchivar (la tabla de transiciones del
 * dominio). Publicar va por `useSermonPublishFlow`, con sus revisiones.
 */
export function useSermonStatusAction() {
    const { t } = useTranslation('sermons');
    const [loading, setLoading] = useState(false);
    const invalidarLista = useInvalidateSermonList();

    const run = async (id: string, action: Exclude<SermonStatusAction, 'publish'>) => {
        setLoading(true);
        try {
            const sermon = await sermonService.changeSermonStatus(id, action);
            void invalidarLista();
            toast.success(t(`statusAction.done.${action}`));
            return sermon;
        } catch (err: any) {
            toast.error(t('statusAction.failed'));
            throw err;
        } finally {
            setLoading(false);
        }
    };

    return { run, loading };
}

/**
 * Pone o quita la fecha de predicación de un sermón (fase 3.1). Escribe SOLO
 * ese campo (`setScheduledDate`): no relee ni reescribe el sermón y no cambia
 * `updatedAt`. Después no se vuelve a leer el sermón abierto: se le pone la
 * fecha en la caché. Releerlo movía la base del editor contra la que se
 * detectan los conflictos (revisión adversarial de la fase 3). La lista sí se
 * marca vieja. `day` es «AAAA-MM-DD» y se guarda a medianoche LOCAL; `null`
 * quita la fecha.
 */
export function useSermonSchedule() {
    const [saving, setSaving] = useState(false);
    const queryClient = useQueryClient();
    const save = async (id: string, day: string | null) => {
        setSaving(true);
        try {
            const fecha = day ? parseLocalDate(day) ?? null : null;
            await sermonService.setScheduledDate(id, fecha);
            queryClient.setQueryData<SermonEntity | null>(['sermon', id], (viejo) =>
                viejo ? Object.assign(Object.create(Object.getPrototypeOf(viejo)), viejo, { scheduledDate: fecha ?? undefined }) : viejo,
            );
            void queryClient.invalidateQueries({ queryKey: ['sermons'] });
        } finally {
            setSaving(false);
        }
    };
    return { save, saving };
}

/**
 * La familia de versiones del sermón abierto (fase 4): una consulta propia
 * (`versionOf`), no la lista entera. Si falla, no hay chip de versiones; el
 * sermón se ve igual. La clave cuelga de `['sermon']`: lo que marca viejo un
 * sermón (publicar, archivar, borrar) la marca también; «Nueva versión» la
 * marca aparte (`useCreateVersionFlow`).
 */
export function useSermonFamily(sermon: SermonEntity | null | undefined) {
    const rootId = sermon ? sermon.versionOf ?? sermon.id : null;
    const query = useQuery({
        queryKey: ['sermon', 'family', rootId],
        queryFn: () => sermonService.getVersionFamily(sermon!),
        enabled: !!sermon,
        staleTime: 60_000,
        retry: false,
    });
    return { family: query.data ?? null, loading: query.isLoading };
}

/**
 * Pone el pasaje de un sermón desde el detalle (fase 4, pedido del fundador:
 * «Falta: pasaje» no decía dónde agregarlo). Solo ese campo; el sermón
 * abierto recibe el pasaje en la caché y la lista se marca vieja.
 */
export function useSermonPassage() {
    const [saving, setSaving] = useState(false);
    const queryClient = useQueryClient();
    const save = async (id: string, references: string[]) => {
        setSaving(true);
        try {
            await sermonService.setBibleReferences(id, references);
            const limpias = [...new Set(references.map((r) => r.trim().replace(/\s+/g, ' ')).filter(Boolean))];
            queryClient.setQueryData<SermonEntity | null>(['sermon', id], (viejo) =>
                viejo ? Object.assign(Object.create(Object.getPrototypeOf(viejo)), viejo, { bibleReferences: limpias }) : viejo,
            );
            void queryClient.invalidateQueries({ queryKey: ['sermons'] });
        } finally {
            setSaving(false);
        }
    };
    return { save, saving };
}

/**
 * Cambios chicos desde el detalle (fase 6.5): la serie (con la limpieza del
 * plan, `assignSermonToSeries`) y la ocasión de una versión (`versionLabel`).
 * Después se relee el sermón y se marca vieja la lista.
 */
export function useSermonQuickEdits() {
    const [saving, setSaving] = useState(false);
    const invalidar = useInvalidateSermonList();
    const correr = async (fn: () => Promise<unknown>) => {
        setSaving(true);
        try {
            await fn();
            await invalidar();
        } finally {
            setSaving(false);
        }
    };
    return {
        saving,
        setSeries: (sermonId: string, seriesId: string | null) => correr(() => seriesService.assignSermonToSeries(seriesId, sermonId)),
        setOccasion: (sermonId: string, label: string | null) => correr(() => sermonService.updateSermon(sermonId, { versionLabel: label })),
    };
}
