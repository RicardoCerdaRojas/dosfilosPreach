import { useEffect, useMemo, useState } from 'react';
import { rutaCalibracion, rutaRevisionPdf } from '@/lib/rutaCalibracion';
import { useAbrirRecursoEnVisor } from './hooks/useAbrirRecursoEnVisor';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/i18n';
import { useFirebase } from '@/context/firebase-context';
import { useUsageLimits } from '@/hooks/useUsageLimits';
import { LibraryResourceEntity, ResourceType } from '@dosfilos/domain';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Loader2, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BarraDePagina } from '@/components/layout/barra-de-pagina';
import { ResourceCard } from './ResourceCard';
import { resourceAnchorId, useHighlightedResource } from './hooks/useHighlightedResource';
import { EditResourceModal } from './EditResourceModal';
import { PhasePreferenceModal } from './PhasePreferenceModal';
import { ConfigureCoreStoresModal } from './ConfigureCoreStoresModal';
import { BalanceBanner } from './components/BalanceBanner';
import { CreditPacksDialog } from './components/CreditPacksDialog';
import { UpgradeRequiredModal } from '@/components/upgrade';
import { processingBalanceService } from '@dosfilos/application';
import { AvisosDeLaBiblioteca } from './components/AvisosDeLaBiblioteca';
import { LibraryProgress } from './components/LibraryProgress';
import { LibraryUploadDialog } from './components/LibraryUploadDialog';
import { LibraryFilters } from './components/LibraryFilters';
import { MetadataBackfillBanner } from './components/MetadataBackfillBanner';
import { LibraryEmptyState } from './components/LibraryEmptyState';
import { useLibraryResources } from './hooks/useLibraryResources';
import { useResourceProcessing } from './hooks/useResourceProcessing';
import { useResourceUpload } from './hooks/useResourceUpload';
import { useResourceMutations } from './hooks/useResourceMutations';
import { cn } from '@/lib/utils';
import { UploadConsentModal } from '@/components/library/UploadConsentModal';
import { ConsultarBiblioteca } from './consultar/ConsultarBiblioteca';
import { LibraryTabs } from './components/LibraryTabs';
import { useVistaDeBiblioteca } from './hooks/useVistaDeBiblioteca';

type ViewMode = 'grid' | 'list';

const ADMIN_EMAIL = 'rdocerda@gmail.com';

/**
 * Library page composer. Glues together data hooks (`useLibraryResources`,
 * `useResourceProcessing`, `useResourceUpload`, `useResourceMutations`) with
 * the presentational components in `./components/`.
 *
 * Owns only UI orchestration state: filters, view mode, modal open/close,
 * resource references for modals.
 */
export function LibraryManager() {
    const abrirEnVisor = useAbrirRecursoEnVisor();
    const { t } = useTranslation('library');
    const { user } = useFirebase();
    const { checkCanAccessLibrary, checkCanUploadDocument } = useUsageLimits();
    const isAdmin = user?.email === ADMIN_EMAIL;

    // ── Access gate (free tier) ─────────────────────────────────────────────
    const [hasLibraryAccess, setHasLibraryAccess] = useState<boolean | null>(null);
    useEffect(() => {
        if (!user) { setHasLibraryAccess(false); return; }
        checkCanAccessLibrary().then(setHasLibraryAccess);
    }, [user, checkCanAccessLibrary]);

    // ── Upload gate — two-stage:
    //    1) `canUploadDocument` — Free tier (libraryDocsLimit=0) or plan cap → UpgradeRequiredModal.
    //    2) Processing balance — paid plan but standard+premium balance both at 0 → CreditPacksDialog.
    //    Stage 2 only runs after stage 1 passes; otherwise free users would see both modals.
    //
    // Both checks were originally sequential awaits inside the click
    // handler, which made "Agregar recurso" feel ~1s sluggish (two
    // Firestore round-trips serialized). Now we prefetch both via
    // react-query on mount, cache them, and the click reads from
    // cache (instant). They're invalidated after every successful
    // upload (`onSuccess` below) so the next click re-validates
    // against the freshly-debited balance.
    const queryClient = useQueryClient();
    const uploadGateKey = ['library', 'uploadGate', user?.uid] as const;
    const { data: uploadGate } = useQuery({
        queryKey: uploadGateKey,
        queryFn: async () => {
            if (!user?.uid) return null;
            const [check, balance] = await Promise.all([
                checkCanUploadDocument(),
                processingBalanceService.getBalance(user.uid),
            ]);
            return {
                canUpload: check.allowed,
                hasBalance: (balance.standardPagesAvailable + balance.premiumPagesAvailable) > 0,
            };
        },
        enabled: !!user?.uid,
        staleTime: 60_000, // 1 min — gate state changes only on upload or plan change
    });

    const [showUploadUpgradeModal, setShowUploadUpgradeModal] = useState(false);
    const [creditPacksOpen, setCreditPacksOpen] = useState(false);
    const handleToggleUploadForm = async () => {
        if (showUploadForm) {
            setShowUploadForm(false);
            return;
        }
        // Cache hit (~99% of the time post-mount): instant resolution.
        // Cache miss (very first interaction before query settled, or
        // after invalidation): fall through to a fresh fetch — slower
        // but keeps the gate authoritative.
        let gate = uploadGate;
        if (!gate) {
            gate = await queryClient.fetchQuery({
                queryKey: uploadGateKey,
                queryFn: async () => {
                    if (!user?.uid) return null;
                    const [check, balance] = await Promise.all([
                        checkCanUploadDocument(),
                        processingBalanceService.getBalance(user.uid),
                    ]);
                    return {
                        canUpload: check.allowed,
                        hasBalance: (balance.standardPagesAvailable + balance.premiumPagesAvailable) > 0,
                    };
                },
            });
        }
        if (!gate?.canUpload) {
            setShowUploadUpgradeModal(true);
            return;
        }
        if (!gate.hasBalance) {
            setCreditPacksOpen(true);
            return;
        }
        setShowUploadForm(true);
    };

    // ── Data + business hooks ───────────────────────────────────────────────
    const userId = hasLibraryAccess ? user?.uid : undefined;
    const data = useLibraryResources(userId);
    const processing = useResourceProcessing({ setIndexStatus: data.setIndexStatus });
    const mutations = useResourceMutations();

    // ── UI state — filters, view mode, modal open/close, modal targets ──────
    const [viewMode, setViewMode] = useState<ViewMode>('grid');
    // Seed the search filter from `?search=...` so the v1.7 corpus
    // recommendations can deep-link into the library with a pre-filled
    // query (\"Buscar en mi biblioteca\" on a recommendation card).
    // The URL is read once on mount; subsequent typing in the search
    // box only updates local state — we don't push back to the URL to
    // avoid a noisy history.
    const [searchParams, setSearchParams] = useSearchParams();
    const { vista, cambiarVista } = useVistaDeBiblioteca(searchParams, setSearchParams);
    const [searchQuery, setSearchQuery] = useState(() => searchParams.get('search') ?? '');
    const [categoryFilter, setCategoryFilter] = useState<ResourceType | 'all'>('all');
    const [onlyWithoutBooks, setOnlyWithoutBooks] = useState(false);
    const [onlyUncalibrated, setOnlyUncalibrated] = useState(false);
    const [showUploadForm, setShowUploadForm] = useState(false);
    const [consentModalOpen, setConsentModalOpen] = useState(false);
    const [editModalOpen, setEditModalOpen] = useState(false);
    const [resourceToEdit, setResourceToEdit] = useState<LibraryResourceEntity | null>(null);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [resourceToDelete, setResourceToDelete] = useState<LibraryResourceEntity | null>(null);
    const [phaseModalOpen, setPhaseModalOpen] = useState(false);
    const [resourceForPhases, setResourceForPhases] = useState<LibraryResourceEntity | null>(null);
    const navigate = useNavigate();
    const [coreStoresModalOpen, setCoreStoresModalOpen] = useState(false);
    const [resourceForCoreStores, setResourceForCoreStores] = useState<LibraryResourceEntity | null>(null);

    // ── Upload hook (depends on user + consent gate callback) ──────────────
    const upload = useResourceUpload({
        userId,
        isAdmin,
        onConsentRequired: () => setConsentModalOpen(true),
        onReview: id => navigate(rutaRevisionPdf(id)),
        onSuccess: () => {
            setShowUploadForm(false);
            // La ficha del libro nuevo (con el avance de la extracción) está en «Mis libros».
            cambiarVista('libros');
            // Balance changed — invalidate the cached gate so the
            // next "Agregar recurso" click sees fresh state (the
            // user might have crossed into 0-balance territory).
            queryClient.invalidateQueries({ queryKey: uploadGateKey });
        },
    });

    // Llegar DESDE UNA CITA del sermón: `?resource=<id>` trae el libro a la
    // vista y lo marca un momento. Si ya no está, lo dice en vez de dejar al
    // pastor buscando un libro que borró.
    const destacado = useHighlightedResource({
        resourceIds: data.resources.map((r) => r.id),
        loading: data.loading,
    });

    // ── Filtered view derived from search + category + metadata ─────────────
    const filteredResources = useMemo(() => {
        const query = searchQuery.toLowerCase();
        return data.resources.filter(resource => {
            const matchesSearch = query === ''
                || resource.title.toLowerCase().includes(query)
                || resource.author.toLowerCase().includes(query);
            const matchesCategory = categoryFilter === 'all' || resource.type === categoryFilter;
            // «Sin libros» significa sin libros Y sin un ámbito que
            // explique la ausencia: una gramática marcada «todo el
            // testamento» no tiene libros a propósito y no es un
            // pendiente. Las fuentes del sistema tampoco se editan.
            const scope = resource.scope ?? 'book';
            const necesitaLibros = !resource.isSystemSource
                && (scope === 'book' || scope === 'pericope')
                && (resource.coversBibleBooks?.length ?? 0) === 0;
            // «Sin calibrar» es lo que separa una cita que dice «p. 142» de
            // una que dice «hoja 150». Las fuentes del sistema no se calibran a
            // mano, así que no son un pendiente de nadie.
            const necesitaCalibrar = !resource.isSystemSource
                && !(resource.pageNumbering?.segments?.length);
            return matchesSearch && matchesCategory
                && (!onlyWithoutBooks || necesitaLibros)
                && (!onlyUncalibrated || necesitaCalibrar);
        });
    }, [data.resources, searchQuery, categoryFilter, onlyWithoutBooks, onlyUncalibrated]);

    // ── Modal open helpers — declarative wrappers for prop drilling ─────────
    const openEdit = (resource: LibraryResourceEntity) => {
        setResourceToEdit(resource);
        setEditModalOpen(true);
    };
    const openDelete = (resource: LibraryResourceEntity) => {
        setResourceToDelete(resource);
        setDeleteDialogOpen(true);
    };
    const openPhases = (resource: LibraryResourceEntity) => {
        setResourceForPhases(resource);
        setPhaseModalOpen(true);
    };
    const openCoreStores = (resource: LibraryResourceEntity) => {
        setResourceForCoreStores(resource);
        setCoreStoresModalOpen(true);
    };

    const confirmDelete = async () => {
        if (!resourceToDelete) return;
        // Keep the dialog open with a spinner while the delete is in
        // flight so the user sees feedback. mutations.deleteResource
        // toasts on completion (success or error). Close after the
        // promise resolves regardless — the dim+spinner on the row
        // covers the gap until the Firestore subscription removes it.
        await mutations.deleteResource(resourceToDelete.id);
        setDeleteDialogOpen(false);
        setResourceToDelete(null);
    };

    // ── Access gate render branches ─────────────────────────────────────────
    if (hasLibraryAccess === null) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
        );
    }
    // Note: we no longer hard-block the page for users without paid plans —
    // Free tier ships in Hito 5 with read access to the curated Core Library.
    // The upload CTA is the only gate (handled below via handleToggleUploadForm).

    return (
        <>
            {/* Un solo encabezado (fase «barra única», 2026-10-17): el título,
                las dos vistas y las acciones viven en la barra de la app. */}
            <BarraDePagina
                titulo={t('header.title')}
                dato={<>
                    {t('header.metaCount', { count: data.resources.length })}
                    {data.indexedCount > 0 && <> · {t('header.metaReady', { count: data.indexedCount })}</>}
                </>}
                controles={<LibraryTabs vista={vista} onCambiar={cambiarVista} />}
                acciones={vista === 'libros' && (<>
                    <AvisosDeLaBiblioteca
                        resources={data.resources}
                        pendingCount={data.actionablePendingCount}
                        extractingCount={data.extractingCount}
                        indexFailed={data.indexFailedResources}
                        failedCount={data.failedCount}
                        isProcessing={processing.bulkProcessing}
                        onProcessAll={() => processing.processAll(data.resources, data.indexStatus)}
                        onRetryIndexing={() => processing.retryFailedIndexing(data.indexFailedResources)}
                    />
                    <Button
                        size="sm"
                        onClick={handleToggleUploadForm}
                        className="gap-1.5"
                        // En el teléfono el rótulo se oculta: el nombre va igual.
                        aria-label={showUploadForm ? t('header.closeButton') : t('header.addButton')}
                    >
                        {showUploadForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                        <span className="hidden sm:inline">{showUploadForm ? t('header.closeButton') : t('header.addButton')}</span>
                    </Button>
                </>)}
            />
            {/* Todo el ancho: antes se cortaba en 1280 px (`max-w-7xl`). */}
            <div className={cn('w-full space-y-5 px-2 py-3 sm:px-4 lg:px-6', vista === 'consultar' && 'py-2')}>
                {vista === 'consultar' ? (
                    <ConsultarBiblioteca resources={data.resources} indexStatus={data.indexStatus} />
                ) : (<>
                <BalanceBanner />

                {/* Los avisos de estado (por procesar, extrayendo, falló, sin
                    calibrar) viven en la pastilla de la barra: `AvisosDeLaBiblioteca`. */}
                <LibraryProgress progress={processing.bulkProcessing ? processing.bulkProgress : null} />


                <LibraryFilters
                    categories={data.categories}
                    searchQuery={searchQuery}
                    categoryFilter={categoryFilter}
                    viewMode={viewMode}
                    onlyWithoutBooks={onlyWithoutBooks}
                    onlyUncalibrated={onlyUncalibrated}
                    onOnlyUncalibratedChange={setOnlyUncalibrated}
                    onSearchChange={setSearchQuery}
                    onCategoryChange={setCategoryFilter}
                    onViewModeChange={setViewMode}
                    onOnlyWithoutBooksChange={setOnlyWithoutBooks}
                />

                {/* v1.7.1 — bulk backfill of smart-match metadata for
                    legacy resources missing `coversBibleBooks`/`scope`.
                    Self-hides when nothing's incomplete. */}
                <MetadataBackfillBanner resources={data.resources} />

                {/* Llegó desde una cita a un libro que ya no está. Se DICE:
                    sin esto el enlace no hace nada y el pastor se queda
                    buscando en su biblioteca algo que borró. */}
                {destacado.notFound && (
                    <div className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-border bg-muted/50 p-3 text-sm">
                        <p className="text-muted-foreground">
                            {t('citedResourceMissing')}
                        </p>
                        <button
                            type="button"
                            onClick={destacado.dismissNotFound}
                            className="shrink-0 text-xs text-muted-foreground underline hover:text-foreground"
                        >
                            {t('citedResourceDismiss')}
                        </button>
                    </div>
                )}

                {data.loading ? (
                    <div className="flex justify-center p-12">
                        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                    </div>
                ) : filteredResources.length === 0 ? (
                    <LibraryEmptyState
                        isLibraryEmpty={data.resources.length === 0}
                        isUploadFormOpen={showUploadForm}
                        onAddFirstResource={() => setShowUploadForm(true)}
                    />
                ) : (
                    <div className={cn(
                        viewMode === 'grid'
                            ? 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5'
                            : 'space-y-2'
                    )}>
                        {filteredResources.map(resource => (
                            <div
                                key={resource.id}
                                id={resourceAnchorId(resource.id)}
                                className={cn(
                                    'rounded-lg transition-shadow',
                                    destacado.highlightedId === resource.id
                                        && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
                                )}
                            >
                            <ResourceCard
                                resource={resource}
                                categories={data.categories}
                                indexStatus={data.indexStatus[resource.id] || 'unknown'}
                                isIndexing={processing.processingResourceId === resource.id}
                                isDeleting={mutations.deletingResourceId === resource.id}
                                isRetryingPremium={mutations.retryingResourceId === resource.id}
                                isCancelling={mutations.cancellingResourceId === resource.id}
                                viewMode={viewMode}
                                onEdit={() => openEdit(resource)}
                                onDelete={() => openDelete(resource)}
                                onIndex={() => processing.processResource(resource)}
                                onReindex={() => processing.reprocessResource(resource)}
                                onRetryPremium={() => mutations.retryWithPremium(resource.id)}
                                onReextractFromImages={() => mutations.reextractFromImages(resource.id)}
                                onCancelExtraction={() => mutations.cancelExtraction(resource.id)}
                                onResume={() => mutations.resumeExtraction(resource.id)}
                                isResuming={mutations.resumingResourceId === resource.id}
                                onPreview={() => abrirEnVisor(resource)}
                                onSetPhases={() => openPhases(resource)}
                                onConfigureCoreStores={isAdmin ? () => openCoreStores(resource) : undefined}
                                // Un recurso del sistema no es del usuario: las reglas
                                // rechazarían la escritura, y ofrecer la acción sería
                                // prometer algo que termina en un error de permisos.
                                onCalibrateNumbering={resource.isSystemSource
                                    ? undefined
                                    : () => navigate(rutaCalibracion(resource.id))}
                                onReviewPdf={resource.isSystemSource
                                    ? undefined
                                    : () => navigate(rutaRevisionPdf(resource.id))}
                            />
                            </div>
                        ))}
                    </div>
                )}
                </>)}
            </div>

            <LibraryUploadDialog open={showUploadForm} onOpenChange={setShowUploadForm} categories={data.categories} upload={upload} />

            <EditResourceModal
                resource={resourceToEdit}
                open={editModalOpen}
                onOpenChange={setEditModalOpen}
                onSave={mutations.saveResource}
            />

            {resourceForCoreStores && (
                <ConfigureCoreStoresModal
                    resource={resourceForCoreStores}
                    open={coreStoresModalOpen}
                    onOpenChange={setCoreStoresModalOpen}
                    onUpdate={() => { /* Firestore subscription auto-updates */ }}
                />
            )}

            {resourceForPhases && (
                <PhasePreferenceModal
                    resource={resourceForPhases}
                    open={phaseModalOpen}
                    onOpenChange={setPhaseModalOpen}
                    onUpdate={() => { /* Firestore subscription auto-updates */ }}
                />
            )}

            <UploadConsentModal
                open={consentModalOpen}
                onAccept={() => { setConsentModalOpen(false); upload.performUploadAfterConsent(); }}
                onCancel={() => setConsentModalOpen(false)}
            />

            <UpgradeRequiredModal
                open={showUploadUpgradeModal}
                onOpenChange={setShowUploadUpgradeModal}
                reason="module_restricted"
                module="Biblioteca personal"
            />

            <CreditPacksDialog open={creditPacksOpen} onOpenChange={setCreditPacksOpen} />

            <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t('deleteDialog.title')}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {resourceToDelete && (
                                <>
                                    {t('deleteDialog.description')} <strong>"{resourceToDelete.title}"</strong>.{' '}
                                    {t('deleteDialog.warning')}
                                </>
                            )}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={mutations.deletingResourceId !== null}>
                            {t('deleteDialog.cancel')}
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={async (e) => {
                                // Block the AlertDialog primitive's
                                // auto-close so the spinner stays
                                // visible until the mutation resolves.
                                // confirmDelete itself closes the
                                // dialog after the promise.
                                e.preventDefault();
                                await confirmDelete();
                            }}
                            disabled={mutations.deletingResourceId !== null}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            {mutations.deletingResourceId !== null && (
                                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                            )}
                            {t('deleteDialog.confirm')}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {processing.confirmDialog}
        </>
    );
}
