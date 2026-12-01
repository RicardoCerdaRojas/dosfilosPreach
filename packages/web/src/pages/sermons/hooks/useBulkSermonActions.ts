import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { sermonService, seriesService } from '@dosfilos/application';
import { sermonStatusActions, type SermonEntity } from '@dosfilos/domain';
import { useInvalidateSermonList } from '@/hooks/use-sermons';
import { useTranslation } from '@/i18n';

/**
 * Archivar, asignar serie y etiquetar varios sermones a la vez (fase 6.4).
 * Uno por uno: si uno falla, los demás siguen, y al final se dice cuántos.
 */
export function useBulkSermonActions(sermons: readonly SermonEntity[], onDone: () => void) {
    const { t } = useTranslation('sermons');
    const invalidar = useInvalidateSermonList();
    const [busy, setBusy] = useState(false);
    const corriendo = useRef(false);

    const correr = async (ids: string[], accion: (id: string) => Promise<boolean>) => {
        // Un segundo clic mientras corre no lanza otra pasada.
        if (corriendo.current) return;
        corriendo.current = true;
        setBusy(true);
        let hechos = 0;
        let fallidos = 0;
        for (const id of ids) {
            try {
                if (await accion(id)) hechos += 1;
            } catch {
                fallidos += 1;
            }
        }
        setBusy(false);
        corriendo.current = false;
        if (hechos > 0) toast.success(t('bulk.done', { count: hechos }));
        if (fallidos > 0) toast.error(t('bulk.failed', { count: fallidos }));
        if (hechos === 0 && fallidos === 0) toast.info(t('bulk.nothing'));
        await invalidar();
        onDone();
    };

    return {
        busy,
        /** Solo los que se pueden archivar (un archivado se salta). */
        archive: (ids: string[]) =>
            correr(ids, async (id) => {
                const s = sermons.find((x) => x.id === id);
                if (!s || !sermonStatusActions(s.status).includes('archive')) return false;
                await sermonService.changeSermonStatus(id, 'archive');
                return true;
            }),
        assignSeries: (ids: string[], seriesId: string | null) =>
            correr(ids, async (id) => {
                await seriesService.assignSermonToSeries(seriesId, id);
                return true;
            }),
        tag: (ids: string[], tag: string) =>
            correr(ids, async (id) => {
                await sermonService.addTagToSermon(id, tag);
                return true;
            }),
    };
}
