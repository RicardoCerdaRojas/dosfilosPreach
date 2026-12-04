import { useCallback, useMemo, useState } from 'react';
import {
    etiquetasVisibles,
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
/** Lo que se puede filtrar y contar en el panel. */
export type Faceta = 'status' | 'plan' | 'book' | 'year' | 'tags' | 'preached';
/** Cuántos sermones da cada opción; `all`, la opción «Todos» (aparte: una etiqueta puede llamarse «all»). */
export interface FacetCount { all: number; by: Map<string, number> }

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
    // Varias etiquetas a la vez: basta con que el sermón tenga una (O).
    const [tags, setTags] = useState<readonly string[]>([]);
    const toggleTag = useCallback((t: string) => setTags((ts) => (ts.includes(t) ? ts.filter((x) => x !== t) : [...ts, t])), []);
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
    const archivo = (book !== 'all' ? 1 : 0) + (year !== 'all' ? 1 : 0) + tags.length + (preached !== 'all' ? 1 : 0);
    const filtering = search.trim() !== '' || (tab === 'sermons' && (status !== 'all' || archivo > 0)) || plan !== 'all';
    const clearFilters = useCallback(() => {
        setSearch('');
        setStatus('all');
        setPlan('all');
        setBook('all');
        setYear('all');
        setTags([]);
        setPreached('all');
    }, []);
    // «Limpiar» del panel: todo lo del panel, no la búsqueda (revisión).
    const clearPanelFilters = useCallback(() => {
        setStatus('all');
        setPlan('all');
        setBook('all');
        setYear('all');
        setTags([]);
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
        // Cada filtro por separado, para contar lo que da cada opción con
        // los OTROS filtros puestos (fase 6, panel de filtros). Cada prueba
        // corre una vez por sermón (revisión), no una vez por faceta.
        const pruebas: Record<Faceta | 'search', (s: SermonEntity) => boolean> = {
            search: busca,
            status: (s) => status === 'all' || s.status === status,
            plan: enPlan,
            book: (s) => book === 'all' || (librosDe.get(s.id) ?? []).some((b) => b.id === book),
            year: (s) => year === 'all' || String(sermonYear(s)) === year,
            // Varias etiquetas afinan: el sermón debe tenerlas todas (Y).
            tags: (s) => tags.every((t) => s.tags.includes(t)),
            preached: (s) => preached === 'all' || (preached === 'yes') === isPreached(s),
        };
        const claves = Object.keys(pruebas) as (Faceta | 'search')[];
        const filas = visibles.map((s) => ({ s, ok: Object.fromEntries(claves.map((c) => [c, pruebas[c](s)])) as Record<Faceta | 'search', boolean> }));
        const pasaSalvo = (ok: Record<Faceta | 'search', boolean>, salvo?: Faceta) => claves.every((c) => c === salvo || ok[c]);
        const enLista = filas.filter((f) => pasaSalvo(f.ok)).map((f) => f.s);
        const listed = sortSermonList(enLista, sort, now);
        // Se cuentan sermones como se ven (con sus versiones adentro), no documentos.
        // `salvo`: la faceta se cuenta sin su propio filtro. Las etiquetas no:
        // con Y, cada una cuenta lo que queda si se agrega a las puestas.
        const contar = (valores: (s: SermonEntity) => readonly string[], salvo?: Faceta): FacetCount => {
            const base = salvo ? filas.filter((f) => pasaSalvo(f.ok, salvo)).map((f) => f.s) : enLista;
            const por = new Map<string, SermonEntity[]>();
            for (const s of base) {
                for (const v of new Set(valores(s))) {
                    const l = por.get(v);
                    if (l) l.push(s);
                    else por.set(v, [s]);
                }
            }
            return { all: groupSermonVersions(base).length, by: new Map([...por].map(([v, ss]) => [v, groupSermonVersions(ss).length])) };
        };
        // Solo en Sermones: en «Estudios en curso» no se muestran.
        const counts: Record<Faceta, FacetCount> | undefined = tab !== 'sermons' ? undefined : {
            status: contar((s) => [s.status], 'status'),
            plan: contar((s) => [s.seriesId || 'none'], 'plan'),
            book: contar((s) => (librosDe.get(s.id) ?? []).map((b) => b.id), 'book'),
            year: contar((s) => (sermonYear(s) ? [String(sermonYear(s))] : []), 'year'),
            tags: contar((s) => s.tags.filter((t) => t.trim())),
            preached: contar((s) => [isPreached(s) ? 'yes' : 'no'], 'preached'),
        };
        // Las opciones salen de los sermones del pastor (no los 66 libros).
        const libros = new Map<string, { id: string; name: string; nameEn: string; order: number; testament: 'OT' | 'NT' }>();
        const anios = new Set<number>();
        const etiquetas = new Set<string>();
        for (const s of visibles) {
            for (const b of librosDe.get(s.id) ?? []) libros.set(b.id, { id: b.id, name: b.nameEs, nameEn: b.nameEn, order: b.canonicalOrder, testament: b.testament });
            const a = sermonYear(s);
            if (a) anios.add(a);
            for (const t of etiquetasVisibles(s.tags)) etiquetas.add(t);
        }
        // Un filtro puesto cuyo valor ya no está (se borró el único sermón de
        // 2023) sigue a la vista en su lista, para que se vea qué filtra.
        if (book !== 'all' && !libros.has(book)) {
            const b = getBookById(book as never);
            if (b) libros.set(b.id, { id: b.id, name: b.nameEs, nameEn: b.nameEn, order: b.canonicalOrder, testament: b.testament });
        }
        if (year !== 'all' && Number(year)) anios.add(Number(year));
        for (const t of tags) etiquetas.add(t);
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
            counts,
            // Para «12 de 86»: todos los sermones de la vista, sin filtros.
            total: groupSermonVersions(visibles).length,
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `now` cuenta por su día (`hoy`).
    }, [sermons, librosDe, status, plan, search, sort, hoy, seedOf, getSeriesName, book, year, tags, preached, tab]);

    return {
        search, setSearch,
        status, setStatus,
        plan, setPlan,
        tab, setTab,
        viewMode, setViewMode,
        sort, setSort,
        archive: { book, setBook, year, setYear, tags, toggleTag, setTags, preached, setPreached, active: archivo },
        filtering, clearFilters, clearPanelFilters,
        ...result,
    };
}

export type SermonsListView = ReturnType<typeof useSermonsListView>;
