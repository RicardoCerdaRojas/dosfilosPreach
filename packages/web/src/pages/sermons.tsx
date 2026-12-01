import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { seriesService } from '@dosfilos/application';
import { pericopesFreedBySeriesChange, type SermonSeriesEntity } from '@dosfilos/domain';
import { toast } from 'sonner';
import { BarraDePagina } from '@/components/layout/barra-de-pagina';
import { Button } from '@/components/ui/button';
import { useFirebase } from '@/context/firebase-context';
import { useFacultyProjects } from '@/hooks/faculty/useFacultyProjects';
import { usePastoralSeedsByUser } from '@/hooks/usePastoralSeedsByUser';
import { useDeleteSermon, useSermons } from '@/hooks/use-sermons';
import { useTranslation } from '@/i18n';
import { cn } from '@/lib/utils';
import { BulkSelectionBar } from './sermons/components/list/BulkSelectionBar';
import { NewSermonMenu } from './sermons/components/list/NewSermonMenu';
import { SermonCard, type SermonItemHandlers } from './sermons/components/list/SermonCard';
import { SermonsEmptyState } from './sermons/components/list/SermonsEmptyState';
import { SermonsListDialogs, type BulkDeleteRequest } from './sermons/components/list/SermonsListDialogs';
import { SermonsListError, SermonsListSkeleton, SermonsNoResults } from './sermons/components/list/SermonsListStates';
import { SermonsTable } from './sermons/components/list/SermonsTable';
import { SermonsToolbar } from './sermons/components/list/SermonsToolbar';
import { StudiesInProgressList } from './sermons/components/list/StudiesInProgressList';
import { useBulkSelection } from './sermons/hooks/useBulkSelection';
import { useCreateVersionFlow } from './sermons/hooks/useCreateVersionFlow';
import { useLinkSermonToProject } from './sermons/hooks/useLinkSermonToProject';
import { useSermonsListView, type SermonsTab } from './sermons/hooks/useSermonsListView';
import { useBulkSermonActions } from './sermons/hooks/useBulkSermonActions';

const POR_PAGINA = 30;

/**
 * La lista de sermones (fase 3: «la lista sirve para el domingo»).
 *
 * Arriba, en la barra única: el título, las vistas (Sermones / Estudios en
 * curso) y «Nuevo». Debajo: lo que se predica esta semana, los filtros y la
 * lista. Las reglas de qué se ve, qué busca y en qué orden están en el
 * dominio (`sermonList`); el estado en `useSermonsListView`.
 */
export function SermonsPage() {
    const { user } = useFirebase();
    const { t } = useTranslation('sermons');
    // Cada render: el hook solo recalcula cuando cambia el día.
    const now = new Date();

    const { sermons, loading, error, refetch } = useSermons({ orderBy: 'updatedAt', order: 'desc' });
    const { bySermonId, seeds, refetch: refetchSeeds } = usePastoralSeedsByUser();
    const { deleteSermon, loading: deleting } = useDeleteSermon();
    const { projects } = useFacultyProjects();
    const projectById = useMemo(() => new Map(projects?.map((p) => [p.id, p]) ?? []), [projects]);
    const [series, setSeries] = useState<SermonSeriesEntity[]>([]);

    useEffect(() => {
        if (!user) return;
        seriesService.getUserSeries(user.uid).then(setSeries).catch((e) => console.error('Error loading series:', e));
    }, [user]);

    const getSeriesName = useCallback((id?: string) => (id ? series.find((s) => s.id === id)?.title ?? null : null), [series]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `bySermonId` es un Map nuevo en cada render; cambia cuando cambian las semillas.
    const seedOf = useCallback((id: string) => bySermonId.get(id), [seeds]);

    const view = useSermonsListView({ sermons, seedOf, getSeriesName, now });

    // Selección por vista: marcar en una no arrastra la otra.
    const sermonSelection = useBulkSelection();
    const studySelection = useBulkSelection();
    const [toDelete, setToDelete] = useState<string | null>(null);
    const [bulk, setBulk] = useState<BulkDeleteRequest | null>(null);
    const [bulkDeleting, setBulkDeleting] = useState(false);
    const [toLinkPlan, setToLinkPlan] = useState<string | null>(null);
    const { sermonToLink, setSermonToLink, linking, linkToProject } = useLinkSermonToProject(refetch);
    const { sermonToVersion, setSermonToVersion, creating: creatingVersion, confirmCreateVersion } = useCreateVersionFlow(refetch);

    const handlers: SermonItemHandlers = {
        onDelete: setToDelete,
        onLink: setSermonToLink,
        onCreateVersion: setSermonToVersion,
        ...(user ? { onLinkPlan: setToLinkPlan } : {}),
    };

    const handleDelete = async () => {
        if (!toDelete) return;
        await deleteSermon(toDelete);
        setToDelete(null);
        void refetch();
        void refetchSeeds();
    };

    const handleBulkDelete = async () => {
        if (!bulk) return;
        setBulkDeleting(true);
        // allSettled: uno que falla no frena al resto.
        const results = await Promise.allSettled(bulk.ids.map((id) => deleteSermon(id)));
        setBulkDeleting(false);
        const ok = results.filter((r) => r.status === 'fulfilled').length;
        const failed = results.length - ok;
        if (ok > 0) toast.success(t('list.bulkDeleted', { count: ok }));
        if (failed > 0) toast.error(t('list.bulkFailed', { count: failed }));
        (bulk.surface === 'sermons' ? sermonSelection : studySelection).clear();
        setBulk(null);
        void refetch();
        void refetchSeeds();
    };

    const hayEstudios = view.studies.length > 0 || sermons.some((s) => !!seedOf(s.id) && s.status === 'draft' && !s.hasContent);
    const tab: SermonsTab = hayEstudios ? view.tab : 'sermons';
    // 6.3 — se dibujan de a 30; un filtro nuevo vuelve a empezar.
    const claveFiltros = [view.search, view.status, view.plan, view.sort, view.archive.book, view.archive.year, view.archive.tag, view.archive.preached].join('|');
    const [limite, setLimite] = useState(POR_PAGINA);
    // Al cambiar un filtro se vuelve a la primera página y se suelta la
    // selección: lo elegido que deja de verse no debe quedar elegido a escondidas.
    const soltarSeleccion = sermonSelection.clear;
    useEffect(() => {
        setLimite(POR_PAGINA);
        soltarSeleccion();
    }, [claveFiltros, soltarSeleccion]);
    const grupos = view.groups.slice(0, limite);
    // La selección (y «Seleccionar todos») es de lo que se VE: borrar en lote
    // no puede llevarse sermones que todavía no se mostraron.
    const pool = grupos.map((g) => g.root.id);
    const enLote = useBulkSermonActions(sermons, sermonSelection.clear);
    const elegidos = () => sermonSelection.selectedIn(pool);

    const barra = (
        <BarraDePagina
            titulo={t('header.title')}
            // Sermones como se ven: las versiones van dentro de su sermón.
            dato={!loading && !error ? t('list.count', { count: view.groups.length }) : undefined}
            controles={hayEstudios ? (
                <div role="group" aria-label={t('list.viewsLabel')} className="inline-flex rounded-lg bg-muted p-[3px]">
                    {(['sermons', 'studies'] as const).map((v) => (
                        <button
                            key={v}
                            type="button"
                            aria-pressed={tab === v}
                            onClick={() => view.setTab(v)}
                            data-testid={`sermons-tab-${v}`}
                            className={cn(
                                'h-[30px] flex-1 rounded-md px-3 text-[13.5px] transition-colors sm:flex-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                tab === v ? 'bg-card font-semibold text-foreground shadow-sm' : 'font-medium text-muted-foreground hover:text-foreground',
                            )}
                        >
                            {v === 'sermons' ? t('list.tabSermons') : `${t('list.tabStudies')} (${view.studies.length})`}
                        </button>
                    ))}
                </div>
            ) : undefined}
            acciones={<NewSermonMenu />}
        />
    );

    if (!loading && !error && sermons.length === 0) {
        return <>{barra}<SermonsEmptyState /></>;
    }

    return (
        <div className="w-full space-y-5 p-4 sm:p-5">
            {barra}

            {tab === 'sermons' && !loading && !error && view.thisWeek.length > 0 && (
                <section aria-labelledby="sermons-this-week" data-testid="sermons-this-week">
                    <h2 id="sermons-this-week" className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-foreground">
                        <CalendarDays className="h-4 w-4 text-primary-text" aria-hidden />
                        {t('list.thisWeek')}
                        <span className="sr-only">— {t('list.thisWeekLabel')}</span>
                    </h2>
                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                        {view.thisWeek.map((s) => (
                            <SermonCard
                                key={s.id}
                                sermon={s}
                                versions={[]}
                                seriesName={getSeriesName(s.seriesId)}
                                project={s.projectId ? projectById.get(s.projectId) ?? null : null}
                                now={now}
                                handlers={handlers}
                                thisWeek
                            />
                        ))}
                    </div>
                </section>
            )}

            <SermonsToolbar
                search={view.search}
                onSearch={view.setSearch}
                status={view.status}
                onStatus={view.setStatus}
                showStatus={tab === 'sermons'}
                plan={view.plan}
                onPlan={view.setPlan}
                series={series}
                getSeriesName={getSeriesName}
                sort={view.sort}
                onSort={view.setSort}
                viewMode={view.viewMode}
                onViewMode={view.setViewMode}
                {...(tab === 'sermons' ? { archive: { state: view.archive, options: view.options } } : {})}
            />

            {loading ? (
                <SermonsListSkeleton viewMode={view.viewMode} />
            ) : error ? (
                <SermonsListError onRetry={() => void refetch()} />
            ) : tab === 'studies' ? (
                <div className="space-y-3">
                    <BulkSelectionBar
                        count={studySelection.selectedIn(view.studies.map((s) => s.id)).length}
                        poolSize={view.studies.length}
                        allSelected={studySelection.allSelected(view.studies.map((s) => s.id))}
                        onToggleAll={() => studySelection.toggleAll(view.studies.map((s) => s.id))}
                        onClear={studySelection.clear}
                        onDelete={() => setBulk({ ids: studySelection.selectedIn(view.studies.map((s) => s.id)), surface: 'studies' })}
                        deleting={bulkDeleting}
                    />
                    <StudiesInProgressList
                        studies={view.studies}
                        seedOf={seedOf}
                        viewMode={view.viewMode}
                        selection={studySelection}
                        onDelete={setToDelete}
                        filtering={view.filtering}
                        onClearFilters={view.clearFilters}
                        now={now}
                    />
                </div>
            ) : view.groups.length === 0 ? (
                <SermonsNoResults message={t('noResults')} {...(view.filtering ? { onClear: view.clearFilters } : {})} />
            ) : (
                <section className="space-y-3" aria-labelledby="sermons-list-heading">
                    <h2 id="sermons-list-heading" className="sr-only">{t('list.tabSermons')}</h2>
                    <BulkSelectionBar
                        count={sermonSelection.selectedIn(pool).length}
                        poolSize={pool.length}
                        allSelected={sermonSelection.allSelected(pool)}
                        onToggleAll={() => sermonSelection.toggleAll(pool)}
                        onClear={sermonSelection.clear}
                        onDelete={() => setBulk({ ids: sermonSelection.selectedIn(pool), surface: 'sermons' })}
                        deleting={bulkDeleting}
                        extra={{
                            busy: enLote.busy,
                            onArchive: () => void enLote.archive(elegidos()),
                            series: series,
                            onAssignSeries: (id) => void enLote.assignSeries(elegidos(), id),
                            pericopesFreed: (id) => pericopesFreedBySeriesChange(sermons.filter((s) => elegidos().includes(s.id)), series, id),
                            onTag: (tag) => void enLote.tag(elegidos(), tag),
                        }}
                    />
                    {view.viewMode === 'table' ? (
                        <SermonsTable
                            groups={grupos}
                            getSeriesName={getSeriesName}
                            projectById={projectById}
                            now={now}
                            handlers={handlers}
                            selection={{
                                isSelected: sermonSelection.isSelected,
                                active: sermonSelection.selectedIn(pool).length > 0,
                                onToggle: sermonSelection.toggle,
                            }}
                        />
                    ) : (
                        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                            {grupos.map(({ root, versions }) => (
                                <SermonCard
                                    key={root.id}
                                    sermon={root}
                                    versions={versions}
                                    seriesName={getSeriesName(root.seriesId)}
                                    project={root.projectId ? projectById.get(root.projectId) ?? null : null}
                                    now={now}
                                    handlers={handlers}
                                    selection={{
                                        selected: sermonSelection.isSelected(root.id),
                                        active: sermonSelection.selectedIn(pool).length > 0,
                                        onToggle: sermonSelection.toggle,
                                    }}
                                />
                            ))}
                        </div>
                    )}
                    {view.groups.length > limite && (
                        <div className="flex justify-center pt-2">
                            <Button variant="outline" onClick={() => setLimite((l) => l + POR_PAGINA)} data-testid="sermons-show-more">
                                {t('list.showMore', { count: view.groups.length - limite })}
                            </Button>
                        </div>
                    )}
                </section>
            )}

            <SermonsListDialogs
                sermons={sermons}
                userId={user?.uid}
                toDelete={toDelete}
                onCancelDelete={() => setToDelete(null)}
                onConfirmDelete={() => void handleDelete()}
                deleting={deleting}
                bulk={bulk}
                onCancelBulk={() => setBulk(null)}
                onConfirmBulk={() => void handleBulkDelete()}
                bulkDeleting={bulkDeleting}
                toLink={sermonToLink ? sermons.find((s) => s.id === sermonToLink) ?? null : null}
                projects={projects ?? []}
                linking={linking}
                onCloseLink={() => setSermonToLink(null)}
                onLink={linkToProject}
                toVersion={sermonToVersion ? sermons.find((s) => s.id === sermonToVersion) ?? null : null}
                creatingVersion={creatingVersion}
                onCloseVersion={() => setSermonToVersion(null)}
                onConfirmVersion={confirmCreateVersion}
                toLinkPlan={toLinkPlan}
                onCloseLinkPlan={() => setToLinkPlan(null)}
                onLinkedPlan={() => void refetch()}
            />
        </div>
    );
}
