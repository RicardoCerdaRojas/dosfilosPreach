import { nextFromBoard, pinFor } from '@/core/utils/nextSermon';
import type { SermonSummary } from '@/domain/models/sermon.model';
import { useNow } from '@/presentation/hooks/useNow';
import { usePlanBoard } from '@/presentation/hooks/usePlanBoard';
import { usePublishedSermons } from '@/presentation/hooks/useSermons';
import { useReaderSettingsStore } from '@/presentation/state/readerSettings.store';

/**
 * Qué se predica este domingo, la misma respuesta en el inicio y en Planes.
 *
 * EN ESTE ORDEN (`pickNextSermon`): lo elegido a mano; lo que tiene fecha esta
 * semana; lo que sigue en el plan en curso; fuera de un plan, el más viejo
 * sin predicar. Elegir («Cambiar» en el inicio, «Predicar este domingo» en
 * Planes) vale hasta el domingo o hasta que se predica.
 */
export function useNextSermon() {
    const { data: groups, isLoading, error, refetch } = usePublishedSermons();
    const { current: plan, plans } = usePlanBoard();
    const pinnedNext = useReaderSettingsStore((s) => s.pinnedNext);
    const setPinnedNext = useReaderSettingsStore((s) => s.setPinnedNext);
    const now = useNow();

    const recent = (groups ?? [])
        .flatMap((g) => g.sermons)
        .sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0));
    // Lo elegido desde Planes puede ser de un plan que no es el en curso.
    const pinPool = plans.flatMap((p) => p.items.flatMap((item) => (item.sermon ? [item.sermon] : [])));
    const { choice, plannedWeek } = nextFromBoard(recent, plan, pinnedNext, now, pinPool);

    return {
        groups,
        isLoading,
        error,
        refetch,
        /** El plan en curso (`pickCurrentPlan`). */
        plan,
        /** Los publicados, del más reciente al más viejo. */
        recent,
        choice,
        next: choice?.kind === 'sermon' ? choice.sermon : undefined,
        pinned: choice?.kind === 'sermon' && choice.pinned,
        /** La semana del plan en curso que corresponde al sermón ofrecido. */
        plannedWeek,
        now,
        /** Este sermón, para este domingo. */
        pin: (sermon: SermonSummary) => setPinnedNext(pinFor(sermon, new Date())),
        /** Volver a lo que diga el plan. */
        followPlan: () => setPinnedNext(null),
    };
}
