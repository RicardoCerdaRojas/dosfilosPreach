import { useCallback, useMemo, useState } from 'react';
import {
    isHiddenFromSermonList,
    localDayFrom,
    isStudyInProgress,
    sermonMatchesSearch,
    sermonsThisWeek,
    sortSermonList,
    type SermonEntity,
    type SermonListSort,
} from '@dosfilos/domain';
import { groupSermonVersions } from '../utils/groupSermonVersions';

export type SermonsViewMode = 'grid' | 'table';
export type SermonsStatusFilter = 'all' | 'draft' | 'published' | 'archived';
export type SermonsTab = 'sermons' | 'studies';

const CLAVE_VISTA = 'dosfilos.sermons.viewMode';
const CLAVE_ORDEN = 'dosfilos.sermons.sort';

/** Lo que el pastor eligió la última vez, en este navegador. Sin almacenamiento, el valor por defecto. */
function leer<T extends string>(clave: string, validos: readonly T[], porDefecto: T): T {
    try {
        const v = window.localStorage.getItem(clave);
        return v && (validos as readonly string[]).includes(v) ? (v as T) : porDefecto;
    } catch {
        return porDefecto;
    }
}
function guardar(clave: string, valor: string): void {
    try {
        window.localStorage.setItem(clave, valor);
    } catch {
        /* sin almacenamiento (ventana privada): se olvida al recargar */
    }
}

interface Options {
    sermons: readonly SermonEntity[];
    /** La semilla del estudio guiado de un sermón, si tiene. */
    seedOf: (id: string) => { passage?: string; updatedAt?: Date } | undefined;
    getSeriesName: (seriesId?: string) => string | null;
    now: Date;
}

/**
 * El estado de la lista de sermones (fase 3.7): filtros, orden, vista y lo que
 * sale de aplicarlos. Las reglas (qué se ve, qué busca, en qué orden) son del
 * dominio (`sermonList`); aquí solo se combinan. La vista y el orden se
 * recuerdan en el navegador (fase 3.5).
 */
export function useSermonsListView({ sermons, seedOf, getSeriesName, now }: Options) {
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState<SermonsStatusFilter>('all');
    const [plan, setPlan] = useState<string>('all');
    const [tab, setTab] = useState<SermonsTab>('sermons');
    const [viewMode, setViewModeState] = useState<SermonsViewMode>(() => leer(CLAVE_VISTA, ['grid', 'table'] as const, 'grid'));
    const [sort, setSortState] = useState<SermonListSort>(() => leer(CLAVE_ORDEN, ['recent', 'upcoming'] as const, 'recent'));

    const setViewMode = useCallback((v: SermonsViewMode) => {
        setViewModeState(v);
        guardar(CLAVE_VISTA, v);
    }, []);
    const setSort = useCallback((v: SermonListSort) => {
        setSortState(v);
        guardar(CLAVE_ORDEN, v);
    }, []);

    // El estado no se ofrece en «Estudios en curso»: allí no cuenta como filtro.
    const filtering = search.trim() !== '' || (tab === 'sermons' && status !== 'all') || plan !== 'all';
    const clearFilters = useCallback(() => {
        setSearch('');
        setStatus('all');
        setPlan('all');
    }, []);

    // Se recalcula al cambiar el DÍA, no a cada render: con la pestaña abierta
    // pasada la medianoche, «esta semana» y «qué falta» siguen al día.
    const hoy = localDayFrom(now);
    const result = useMemo(() => {
        const enPlan = (s: SermonEntity) => (plan === 'all' ? true : plan === 'none' ? !s.seriesId : s.seriesId === plan);
        const busca = (s: SermonEntity) => sermonMatchesSearch(s, search, [getSeriesName(s.seriesId), seedOf(s.id)?.passage, s.category, s.versionLabel]);

        const visibles = sermons.filter((s) => !isHiddenFromSermonList(s, !!seedOf(s.id)));
        const listed = sortSermonList(
            visibles.filter((s) => (status === 'all' || s.status === status) && enPlan(s) && busca(s)),
            sort,
            now,
        );
        const studies = sermons
            .filter((s) => isStudyInProgress(s, !!seedOf(s.id)) && enPlan(s) && busca(s))
            // Lo último estudiado primero: la semilla cambia aunque el sermón no.
            .sort((a, b) => (seedOf(b.id)?.updatedAt ?? b.updatedAt).getTime() - (seedOf(a.id)?.updatedAt ?? a.updatedAt).getTime());

        return {
            listed,
            groups: groupSermonVersions(listed),
            studies,
            // «Esta semana» no depende de los filtros: es lo del domingo, siempre.
            thisWeek: sermonsThisWeek(visibles, now),
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `now` cuenta por su día (`hoy`).
    }, [sermons, status, plan, search, sort, hoy, seedOf, getSeriesName]);

    return {
        search, setSearch,
        status, setStatus,
        plan, setPlan,
        tab, setTab,
        viewMode, setViewMode,
        sort, setSort,
        filtering, clearFilters,
        ...result,
    };
}
