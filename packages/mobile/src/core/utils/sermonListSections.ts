import { sermonMatchesSearch, sermonsThisWeek, storedDay, type SermonListItem } from '@dosfilos/domain';

import type { SermonListGroup, SermonSummary } from '@/domain/models/sermon.model';

/**
 * La lista de sermones de la tablet (T2, «tablet al día», 2026-12-06).
 *
 * Antes iba agrupada por plan, con «Sin plan» siempre al final y, dentro de
 * cada grupo, por fecha de publicación: el sermón recién escrito sin plan
 * quedaba abajo de todo y la lista parecía alfabética (lo vio el fundador).
 *
 * Ahora, como en la web: arriba «Esta semana» (fecha de predicación de hoy a
 * seis días, la misma regla que `sermonsThisWeek`) y debajo todos juntos, del
 * más reciente al más antiguo por su día: la fecha de predicación, o la de
 * publicación si no tiene. La búsqueda es la de la web (sin acentos, cada
 * palabra, pasajes, etiquetas y el nombre del plan).
 */
export interface SermonListSections {
    week: SermonSummary[];
    all: SermonSummary[];
    /** El nombre del plan de cada sermón que tiene uno. */
    seriesTitleOf: ReadonlyMap<string, string>;
}

/** El día de un sermón para la lista, «AAAA-MM-DD»: el de predicación o, si no, el de publicación. */
export function sermonListDay(s: Pick<SermonSummary, 'scheduledDate' | 'publishedAt'>): string | null {
    return storedDay(s.scheduledDate) ?? storedDay(s.publishedAt);
}

const comoItem = (s: SermonSummary): SermonListItem => ({ ...s, updatedAt: s.updatedAt ?? new Date(0) });

export function sermonListSections(groups: readonly SermonListGroup[], now: Date, query: string): SermonListSections {
    const seriesTitleOf = new Map<string, string>();
    const todos: SermonSummary[] = [];
    for (const g of groups) {
        for (const s of g.sermons) {
            if (g.seriesTitle) seriesTitleOf.set(s.id, g.seriesTitle);
            todos.push(s);
        }
    }
    const visibles = todos.filter((s) => sermonMatchesSearch(comoItem(s), query, [seriesTitleOf.get(s.id)]));
    const semana = new Set(sermonsThisWeek(visibles.map(comoItem), now).map((s) => s.id));
    const week = visibles.filter((s) => semana.has(s.id)).sort((a, b) => (sermonListDay(a)! < sermonListDay(b)! ? -1 : 1));
    const all = visibles
        .filter((s) => !semana.has(s.id))
        .sort((a, b) => {
            const da = sermonListDay(a) ?? '';
            const db = sermonListDay(b) ?? '';
            if (da !== db) return da < db ? 1 : -1;
            return (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0);
        });
    return { week, all, seriesTitleOf };
}
