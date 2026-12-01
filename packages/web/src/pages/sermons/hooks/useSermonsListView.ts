import { useCallback, useMemo, useState } from 'react';
import {
    isHiddenFromSermonList,
    isPreached,
    localDayFrom,
    getBookById,
    sermonPassageBooks,
    sermonYear,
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
    const [sort, setSortState] = useState<SermonListSort>(() => leer(CLAVE_ORDEN, ['recent', 'upcoming', 'canonical'] as const, 'recent'));
    // Fase 6.2: el archivo de años.
    const [book, setBook] = useState<string>('all');
    const [year, setYear] = useState<string>('all');
    const [tag, setTag] = useState<string>('all');
    const [preached, setPreached] = useState<'all' | 'yes' | 'no'>('all');

    const setViewMode = useCallback((v: SermonsViewMode) => {
        setViewModeState(v);
        guardar(CLAVE_VISTA, v);
    }, []);
    const setSort = useCallback((v: SermonListSort) => {
        setSortState(v);
        guardar(CLAVE_ORDEN, v);
    }, []);

    // El estado no se ofrece en «Estudios en curso»: allí no cuenta como filtro.
    // Los del archivo (libro, año, etiqueta, predicado) son de Sermones, como el estado.
    const archivo = (book !== 'all' ? 1 : 0) + (year !== 'all' ? 1 : 0) + (tag !== 'all' ? 1 : 0) + (preached !== 'all' ? 1 : 0);
    const filtering = search.trim() !== '' || (tab === 'sermons' && (status !== 'all' || archivo > 0)) || plan !== 'all';
    const clearFilters = useCallback(() => {
        setSearch('');
        setStatus('all');
        setPlan('all');
        setBook('all');
        setYear('all');
        setTag('all');
        setPreached('all');
    }, []);

    // Se recalcula al cambiar el DÍA, no a cada render: con la pestaña abierta
    // pasada la medianoche, «esta semana» y «qué falta» siguen al día.
    const hoy = localDayFrom(now);
    // Los libros de cada sermón se leen una vez por lista, no en cada tecla
    // del buscador (revisión de la fase 6).
    const librosDe = useMemo(() => new Map(sermons.map((s) => [s.id, sermonPassageBooks(s.bibleReferences)])), [sermons]);
    const result = useMemo(() => {
        const enPlan = (s: SermonEntity) => (plan === 'all' ? true : plan === 'none' ? !s.seriesId : s.seriesId === plan);
        const busca = (s: SermonEntity) => sermonMatchesSearch(s, search, [getSeriesName(s.seriesId), seedOf(s.id)?.passage, s.category, s.versionLabel]);

        const visibles = sermons.filter((s) => !isHiddenFromSermonList(s, !!seedOf(s.id)));
        const delArchivo = (s: SermonEntity) =>
            (book === 'all' || (librosDe.get(s.id) ?? []).some((b) => b.id === book)) &&
            (year === 'all' || String(sermonYear(s)) === year) &&
            (tag === 'all' || s.tags.includes(tag)) &&
            (preached === 'all' || (preached === 'yes') === isPreached(s));
        const listed = sortSermonList(
            visibles.filter((s) => (status === 'all' || s.status === status) && enPlan(s) && busca(s) && delArchivo(s)),
            sort,
            now,
        );
        // Las opciones salen de los sermones del pastor (no los 66 libros).
        const libros = new Map<string, { id: string; name: string; nameEn: string; order: number }>();
        const anios = new Set<number>();
        const etiquetas = new Set<string>();
        for (const s of visibles) {
            for (const b of librosDe.get(s.id) ?? []) libros.set(b.id, { id: b.id, name: b.nameEs, nameEn: b.nameEn, order: b.canonicalOrder });
            const a = sermonYear(s);
            if (a) anios.add(a);
            for (const t of s.tags) if (t.trim()) etiquetas.add(t);
        }
        // Un filtro puesto cuyo valor ya no está (se borró el único sermón de
        // 2023) sigue a la vista en su lista, para que se vea qué filtra.
        if (book !== 'all' && !libros.has(book)) {
            const b = getBookById(book as never);
            if (b) libros.set(b.id, { id: b.id, name: b.nameEs, nameEn: b.nameEn, order: b.canonicalOrder });
        }
        if (year !== 'all' && Number(year)) anios.add(Number(year));
        if (tag !== 'all') etiquetas.add(tag);
        const options = {
            books: [...libros.values()].sort((a, b) => a.order - b.order),
            years: [...anios].sort((a, b) => b - a),
            tags: [...etiquetas].sort((a, b) => a.localeCompare(b, 'es')),
        };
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
            options,
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `now` cuenta por su día (`hoy`).
    }, [sermons, librosDe, status, plan, search, sort, hoy, seedOf, getSeriesName, book, year, tag, preached]);

    return {
        search, setSearch,
        status, setStatus,
        plan, setPlan,
        tab, setTab,
        viewMode, setViewMode,
        sort, setSort,
        archive: { book, setBook, year, setYear, tag, setTag, preached, setPreached, active: archivo },
        filtering, clearFilters,
        ...result,
    };
}
