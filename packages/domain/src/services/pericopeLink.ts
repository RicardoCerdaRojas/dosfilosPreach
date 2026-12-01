import type { PlannedSermon } from '../entities/SermonSeries';

/**
 * Asociar un sermón a una perícopa del plan de una serie (D6, fase 2.7).
 *
 * Pedido del fundador (2026-11-30): un sermón escrito o conseguido fuera de
 * Preach también es parte de la serie. Antes solo se podía desde el plan
 * («Vincular sermón existente»); ahora también al crear el sermón y desde su
 * página. Las dos puertas usan esta regla:
 *  - la perícopa elegida apunta al sermón (`draftId`);
 *  - si el sermón ya ocupaba OTRA perícopa de la misma serie, se mueve (una
 *    perícopa por sermón);
 *  - si la perícopa tenía otro sermón, ese queda reemplazado y se dice cuál
 *    (la pantalla pide confirmación antes);
 *  - `draftIds` de la serie suma el sermón y suelta al reemplazado si ya no
 *    ocupa ninguna perícopa.
 */
export interface PericopeOption {
    id: string;
    week: number;
    title: string;
    passage: string;
    scheduledDate?: Date | undefined;
    /** Otro sermón que ya la ocupa (`null` si está libre o es este mismo). */
    occupiedBy: string | null;
}

type SeriesLike = { draftIds?: string[] | undefined; sermonIds?: string[] | undefined; metadata?: { plannedSermons?: PlannedSermon[] | undefined } | undefined };

export function pericopeOptions(series: SeriesLike, sermonId: string | null): PericopeOption[] {
    return (series.metadata?.plannedSermons ?? []).map((p) => ({
        id: p.id,
        week: p.week,
        title: p.title,
        passage: p.passage,
        scheduledDate: p.scheduledDate,
        occupiedBy: p.draftId && p.draftId !== sermonId ? p.draftId : null,
    }));
}

export function linkSermonToPericope(
    series: SeriesLike,
    plannedSermonId: string,
    sermonId: string,
): { plannedSermons: PlannedSermon[]; draftIds: string[]; replaced: string | null; pericope: PlannedSermon } {
    const plan = series.metadata?.plannedSermons ?? [];
    const destino = plan.find((p) => p.id === plannedSermonId);
    if (!destino) throw new Error('La perícopa ya no está en el plan');
    const replaced = destino.draftId && destino.draftId !== sermonId ? destino.draftId : null;
    const plannedSermons = plan.map((p) => {
        if (p.id === plannedSermonId) return { ...p, draftId: sermonId };
        if (p.draftId === sermonId) {
            const { draftId: _movido, ...resto } = p;
            return resto as PlannedSermon;
        }
        return p;
    });
    const ocupa = (id: string) => plannedSermons.some((p) => p.draftId === id);
    const draftIds = [...new Set([...(series.draftIds ?? []), sermonId])].filter((id) => id !== replaced || ocupa(id));
    return { plannedSermons, draftIds, replaced, pericope: { ...destino, draftId: sermonId } };
}

/**
 * Sacar un sermón de una serie: de `draftIds`, `sermonIds` y de la perícopa
 * del plan que ocupaba. Lo usa asociar a OTRA serie (revisión adversarial: el
 * plan viejo seguía apuntándolo) y el reemplazado de una perícopa.
 */
export function detachSermonFromSeries(
    series: SeriesLike,
    sermonId: string,
): { draftIds: string[]; sermonIds: string[]; plannedSermons: PlannedSermon[] } {
    return {
        draftIds: (series.draftIds ?? []).filter((id) => id !== sermonId),
        sermonIds: (series.sermonIds ?? []).filter((id) => id !== sermonId),
        plannedSermons: (series.metadata?.plannedSermons ?? []).map((p) => {
            if (p.draftId !== sermonId) return p;
            const { draftId: _fuera, ...resto } = p;
            return resto as PlannedSermon;
        }),
    };
}

/**
 * Cuántas perícopas del plan quedan libres si estos sermones pasan a la serie
 * `destino` (o a ninguna). La pantalla lo dice y pide confirmación antes:
 * rehacer cada asociación es a mano (revisión de la fase 6).
 */
export function pericopesFreedBySeriesChange(
    sermons: readonly { id: string; seriesId?: string | null }[],
    series: readonly (SeriesLike & { id: string })[],
    destino: string | null,
): number {
    let n = 0;
    for (const s of sermons) {
        if (!s.seriesId || s.seriesId === destino) continue;
        const actual = series.find((x) => x.id === s.seriesId);
        n += (actual?.metadata?.plannedSermons ?? []).filter((p) => p.draftId === s.id).length;
    }
    return n;
}
