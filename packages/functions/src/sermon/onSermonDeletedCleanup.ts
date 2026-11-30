import { onDocumentDeleted } from 'firebase-functions/v2/firestore';
import { getFirestore } from 'firebase-admin/firestore';
import { isAccountBeingPurged } from '../account/deletionState';

/**
 * Lo que una serie debe cambiar cuando se borra el sermón `id`, o `null` si
 * no lo nombra. Quita el id de `sermonIds` y `draftIds`, y de las perícopas
 * del plan (`draftId`, `draftIds`): la perícopa queda libre, sin sermón.
 */
export function seriesCleanupFor(serie: Record<string, any>, id: string): Record<string, unknown> | null {
    const cambios: Record<string, unknown> = {};
    for (const campo of ['sermonIds', 'draftIds'] as const) {
        const lista = serie[campo];
        if (Array.isArray(lista) && lista.includes(id)) cambios[campo] = lista.filter((x: unknown) => x !== id);
    }
    const plan = serie.metadata?.plannedSermons;
    if (Array.isArray(plan)) {
        let tocado = false;
        const nuevo = plan.map((p: Record<string, any>) => {
            const nombra = p?.draftId === id || (Array.isArray(p?.draftIds) && p.draftIds.includes(id));
            if (!nombra) return p;
            tocado = true;
            const { draftId: _quitado, ...resto } = p;
            const draftIds = Array.isArray(p.draftIds) ? p.draftIds.filter((x: unknown) => x !== id) : undefined;
            const otro = p.draftId === id ? draftIds?.[0] : p.draftId;
            return { ...resto, ...(otro ? { draftId: otro } : {}), ...(draftIds ? { draftIds } : {}) };
        });
        if (tocado) cambios['metadata.plannedSermons'] = nuevo;
    }
    return Object.keys(cambios).length ? cambios : null;
}

/**
 * Borrar un sermón limpia lo que depende de él (fase 2.6 del módulo de
 * sermones, hallazgo E9). Antes quedaban huérfanas sus subcolecciones
 * (anotaciones, historial de contenido, chats del asistente) y la serie
 * seguía apuntando a un sermón inexistente (había un script a mano para eso).
 * Las versiones (`versionOf`) se conservan: la lista ya las muestra sueltas.
 * Borrar la cuenta tiene su propia limpieza.
 */
export const onSermonDeletedCleanup = onDocumentDeleted(
    { document: 'sermons/{sermonId}', region: 'us-central1' },
    async (event) => {
        const id = event.params.sermonId;
        const userId = event.data?.data()?.userId as string | undefined;
        if (await isAccountBeingPurged(userId)) return;
        const db = getFirestore();
        await db.recursiveDelete(db.collection('sermons').doc(id));
        if (!userId) return;
        const series = await db.collection('series').where('userId', '==', userId).get();
        await Promise.all(
            series.docs.map(async (d) => {
                const cambios = seriesCleanupFor(d.data(), id);
                if (cambios) await d.ref.update(cambios);
            }),
        );
    },
);
