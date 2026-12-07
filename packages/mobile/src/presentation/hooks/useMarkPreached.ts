import { useTranslation } from 'react-i18next';

import { quickPreachingLog } from '@/core/utils/planWeek';
import { createTapGuard } from '@/core/utils/tapGuard';
import { usePreachingLogMutations } from '@/presentation/hooks/useSermons';
import { useUIStore } from '@/presentation/state/ui.store';

/**
 * Un registro por sermón cada tres segundos, entre TODAS las pantallas: el
 * «Sí» del inicio y «Ya la prediqué» de Planes pueden apuntar al mismo.
 */
const guard = createTapGuard(3000);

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
        // Doble toque: el segundo llega antes de que el botón desaparezca.
        if (!guard.allow(sermonId)) return;
        const log = quickPreachingLog(at);
        add.mutate({ id: sermonId, log });
        showToast(t('sermons:marked_preached'), 'success', 6000, {
            label: t('common:undo'),
            onPress: () => {
                guard.release(sermonId);
                remove.mutate({ id: sermonId, log });
            },
        });
    };
}
