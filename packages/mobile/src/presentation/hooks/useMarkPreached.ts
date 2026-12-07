import { useTranslation } from 'react-i18next';

import { quickPreachingLog } from '@/core/utils/planWeek';
import { usePreachingLogMutations } from '@/presentation/hooks/useSermons';
import { useUIStore } from '@/presentation/state/ui.store';

/**
 * «Ya la prediqué»: registra una predicación de cualquier sermón, con
 * «Deshacer» en el aviso.
 *
 * Escribe en `preachingHistory` por el MISMO camino que salir del atril y que
 * «Marcar como predicado» del detalle (`addPreachingLog` → `toFirestoreLog`),
 * y el «Deshacer» quita ese mismo registro. La caché de las listas se ajusta
 * en el acto (`bumpPreached`): el plan avanza aunque no haya red.
 */
export function useMarkPreached() {
    const { t } = useTranslation();
    const { add, remove } = usePreachingLogMutations();
    const showToast = useUIStore((s) => s.showToast);

    return (sermonId: string, at: Date) => {
        const log = quickPreachingLog(at);
        add.mutate({ id: sermonId, log });
        showToast(t('sermons:marked_preached'), 'success', 6000, {
            label: t('common:undo'),
            onPress: () => remove.mutate({ id: sermonId, log }),
        });
    };
}
