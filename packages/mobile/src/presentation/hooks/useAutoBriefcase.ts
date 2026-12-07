import { useEffect, useRef } from 'react';
import { useIsFocused } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { briefcaseVersions } from '@/data/offline/offlineSermons';
import { pendingSaves, type BriefcaseCandidate } from '@/core/utils/autoBriefcase';
import { saveToBriefcase } from '@/presentation/hooks/useSermonBriefcase';
import { useAuthStore } from '@/presentation/state/auth.store';
import { useConnectivityStore } from '@/presentation/state/connectivity.store';
import { useUIStore } from '@/presentation/state/ui.store';

/**
 * Guarda solos, con red, los sermones que vienen (`briefcaseTargets`). Uno a
 * la vez, sin repetir en la sesión el mismo intento; si alguno falla se AVISA
 * con un solo aviso (antes el pastor se enteraba el domingo, sin red).
 *
 * Solo con el inicio a la vista: el inicio sigue montado debajo del atril, y
 * bajar sermones o mostrar un aviso rojo a mitad de la predicación no es
 * aceptable (revisión adversarial).
 */
export function useAutoBriefcase(targets: readonly BriefcaseCandidate[]) {
    const uid = useAuthStore((s) => s.user?.id);
    const offline = useConnectivityStore((s) => s.offline);
    const showToast = useUIStore((s) => s.showToast);
    const focused = useIsFocused();
    const queryClient = useQueryClient();
    const { t } = useTranslation();
    const tried = useRef(new Set<string>());
    const inFlight = useRef(new Set<string>());
    const signature = targets.map((s) => `${s.id}@${s.updatedAt?.getTime() ?? 0}`).join(',');

    useEffect(() => {
        if (!focused || offline || !uid || !targets.length) return;
        let cancelled = false;
        void (async () => {
            const versions = await briefcaseVersions(uid, targets.map((s) => s.id)).catch(() => null);
            if (!versions || cancelled) return;
            const failed: string[] = [];
            for (const sermon of pendingSaves(targets, versions)) {
                if (cancelled) break;
                const attempt = `${sermon.id}@${sermon.updatedAt?.getTime() ?? 0}`;
                if (tried.current.has(attempt) || inFlight.current.has(sermon.id)) continue;
                tried.current.add(attempt);
                inFlight.current.add(sermon.id);
                try {
                    // Si se cerró sesión entretanto, esto lanza y no escribe.
                    const entry = await saveToBriefcase(sermon.id, { fromServer: true });
                    queryClient.setQueryData(['briefcase', sermon.id], entry);
                    void queryClient.invalidateQueries({ queryKey: ['briefcase', 'ids'] });
                } catch {
                    failed.push(sermon.title);
                } finally {
                    inFlight.current.delete(sermon.id);
                }
            }
            if (!cancelled && failed.length) {
                const message =
                    failed.length === 1
                        ? t('home:auto_offline_failed', { title: failed[0] })
                        : t('home:auto_offline_failed_many', { n: failed.length });
                showToast(message, 'error', 6000);
            }
        })();
        return () => {
            cancelled = true;
        };
        // La firma resume los sermones y su versión.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [focused, offline, uid, signature]);
}
