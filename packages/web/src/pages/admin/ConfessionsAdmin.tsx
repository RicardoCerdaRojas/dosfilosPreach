import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
    Loader2,
    ArrowLeft,
    RefreshCw,
    ScrollText,
    AlertCircle,
    Sparkles,
    CheckCircle2,
} from 'lucide-react';
import { useTranslation } from '@/i18n';
import { useAdminAuth } from '@/hooks/admin/useAdminAuth';
import { useConfessionCatalog, useConfessionSections } from '@/hooks/admin/useConfessionCatalog';
import { useIngestCoreLibrary } from '@/hooks/admin/useIngestCoreLibrary';
import { useTagDoctrineLevels } from '@/hooks/admin/useTagDoctrineLevels';
import { useApproveDoctrineLevels } from '@/hooks/admin/useApproveDoctrineLevels';
import {
    esAprobable,
    filtrarSecciones,
    FILTROS_DE_SECCIONES,
    type Confession,
    type FiltroDeSecciones,
} from '@dosfilos/domain';
import { useConfirm } from '@/hooks/useConfirm';
import { STATUS_TONE } from './confesiones/tonos';
import { ConfessionCard } from './confesiones/ConfessionCard';
import { SectionRow } from './confesiones/SectionRow';
import { FILTROS_DEL_CATALOGO, pasaFiltroDelCatalogo, type FiltroDelCatalogo } from './confesiones/filtroDelCatalogo';

/**
 * Admin viewer + ingest control for the Pastoral Fidelity CORE Library
 * confession catalog. Lists every catalog entry from Firestore, surfaces
 * ingest status (complete / partial / pending / not-applicable), and lets
 * super_admins trigger the ingest callable for a single source or the
 * whole catalog. Drill-down navigates to a section list per confession.
 */
export function ConfessionsAdmin() {
    const navigate = useNavigate();
    const { confessionId } = useParams<{ confessionId?: string }>();
    const { t } = useTranslation('admin');
    const { isAdmin, loading: authLoading } = useAdminAuth();
    const { confessions, progreso, loading, refresh } = useConfessionCatalog();
    const { ingest, isLoading: ingesting } = useIngestCoreLibrary();

    const [selectedFilter, setSelectedFilter] = useState<FiltroDelCatalogo>('all');

    if (authLoading || !isAdmin) {
        return (
            <div className="flex items-center justify-center min-h-screen">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    if (confessionId) {
        const confession = confessions.find((c) => c.id === confessionId) ?? null;
        return (
            <ConfessionDetailView
                confession={confession}
                onBack={() => {
                    // Al volver, el catálogo cuenta de nuevo lo etiquetado y revisado.
                    void refresh();
                    navigate('/dashboard/admin/confessions');
                }}
                onProgress={refresh}
            />
        );
    }

    const handleIngestAll = async () => {
        const ok = await ingest();
        if (ok) await refresh();
    };

    const filtered = confessions.filter((c) => pasaFiltroDelCatalogo(c, progreso[c.id], selectedFilter));

    return (
        <div className="p-6 max-w-[95%] mx-auto">
            <div className="flex items-center gap-3 mb-6">
                <Button variant="outline" onClick={() => navigate('/dashboard/admin')}>
                    <ArrowLeft className="h-4 w-4 mr-2" />
                    {t('common.back')}
                </Button>
                <h1 className="text-2xl font-bold flex items-center gap-2">
                    <ScrollText className="h-6 w-6 text-primary" />
                    {t('confessions.title')}
                </h1>
            </div>

            <Card className="p-4 mb-6">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                    <div>
                        <p className="text-sm text-muted-foreground">
                            {t('confessions.description')}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                            {t('confessions.totalCount', { count: confessions.length })}
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button variant="outline" onClick={refresh} disabled={loading}>
                            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
                            {t('common.refresh')}
                        </Button>
                        <Button onClick={handleIngestAll} disabled={ingesting}>
                            {ingesting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                            {t('confessions.ingestAll')}
                        </Button>
                    </div>
                </div>
            </Card>

            <div className="flex gap-2 mb-4 flex-wrap">
                {FILTROS_DEL_CATALOGO.map((f) => (
                    <Button
                        key={f}
                        size="sm"
                        variant={selectedFilter === f ? 'default' : 'outline'}
                        onClick={() => setSelectedFilter(f)}
                    >
                        {t(`confessions.filter.${f}`)}
                    </Button>
                ))}
            </div>

            {loading ? (
                <div className="flex items-center justify-center py-24">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
            ) : filtered.length === 0 ? (
                <Card className="p-12 text-center">
                    <AlertCircle className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
                    <p className="text-muted-foreground">{t('confessions.empty')}</p>
                    <p className="text-xs text-muted-foreground mt-2">{t('confessions.emptyHint')}</p>
                </Card>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filtered.map((c) => (
                        <ConfessionCard
                            key={c.id}
                            confession={c}
                            progreso={progreso[c.id]}
                            onOpen={() => navigate(`/dashboard/admin/confessions/${c.id}`)}
                            onIngest={async () => {
                                const r = await ingest([c.id]);
                                if (r) await refresh();
                            }}
                            ingesting={ingesting}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}

interface DetailProps {
    confession: Confession | null;
    onBack: () => void;
    /** Vuelve a contar el avance del catálogo tras etiquetar o aprobar. */
    onProgress: () => void;
}

function ConfessionDetailView({ confession, onBack, onProgress }: DetailProps) {
    const { t } = useTranslation('admin');
    const { sections, loading, refresh: refreshSections } = useConfessionSections(confession?.id ?? null);
    const { tag, isLoading: tagging } = useTagDoctrineLevels();
    const { approve, isLoading: approving } = useApproveDoctrineLevels();
    const { confirm, confirmDialog } = useConfirm();
    const [filtro, setFiltro] = useState<FiltroDeSecciones>('all');
    const visibles = useMemo(() => filtrarSecciones(sections, filtro), [sections, filtro]);
    const aprobablesVisibles = useMemo(() => visibles.filter(esAprobable), [visibles]);

    const refresh = () => {
        refreshSections();
        onProgress();
    };

    if (!confession) {
        return (
            <div className="p-6 max-w-3xl mx-auto">
                <Button variant="outline" onClick={onBack}>
                    <ArrowLeft className="h-4 w-4 mr-2" />
                    {t('common.back')}
                </Button>
                <Card className="p-12 text-center mt-6">
                    <p className="text-muted-foreground">{t('confessions.notFound')}</p>
                </Card>
            </div>
        );
    }

    const handleTag = async () => {
        const ok = await tag({ confessionIds: [confession.id] });
        if (ok) refresh();
    };

    const handleTagForce = async () => {
        if (!await confirm({ body: t('confessions.tagForceConfirm') })) return;
        const ok = await tag({ confessionIds: [confession.id], force: true });
        if (ok) refresh();
    };

    const handleApproveVisible = async () => {
        const count = aprobablesVisibles.length;
        // D4: las distintivas se revisan una por una; si el filtro las incluye
        // sin mostrarlas aparte, el aviso lo dice con su número.
        const distintivas = filtro === 'distinctive'
            ? 0
            : aprobablesVisibles.filter((s) => s.doctrineLevel === 'distinctive').length;
        const body = [
            t('confessions.approveConfirm', { count, filter: t(`confessions.sectionFilter.${filtro}`) }),
            distintivas > 0 ? t('confessions.approveIncludesDistinctive', { count: distintivas }) : '',
        ].filter(Boolean).join(' ');
        if (!await confirm({ body })) return;
        const ok = await approve({
            confessionId: confession.id,
            sections: aprobablesVisibles.map((s) => ({ sectionId: s.sectionId, doctrineLevel: s.doctrineLevel! })),
        });
        if (ok) refresh();
    };

    const pendingReview = sections.filter(esAprobable).length;
    const untagged = sections.filter((s) => !s.doctrineLevel).length;

    return (
        <div className="p-6 max-w-4xl mx-auto">
            <Button variant="outline" onClick={onBack}>
                <ArrowLeft className="h-4 w-4 mr-2" />
                {t('common.back')}
            </Button>

            <Card className="p-5 mt-6 mb-6">
                <h1 className="text-2xl font-bold">{confession.title}</h1>
                <p className="text-sm text-muted-foreground mt-1">{confession.shortTitle}</p>
                <div className="flex items-center gap-2 mt-3 flex-wrap">
                    <Badge variant="outline">{confession.tradition}</Badge>
                    <Badge variant="outline">{String(confession.year)}</Badge>
                    <Badge variant="outline" className={STATUS_TONE[confession.ingestStatus]}>
                        {t(`confessions.status.${confession.ingestStatus}`)}
                    </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-3">{confession.rightsStatus}</p>
                {confession.spanishEdition && (
                    <p className="text-xs text-muted-foreground mt-1" lang="es">
                        {t('confessions.spanishEdition')}: {confession.spanishEdition}
                    </p>
                )}

                {sections.length > 0 && (
                    <div className="flex items-center gap-3 mt-4 flex-wrap">
                        <Button size="sm" onClick={handleTag} disabled={tagging || untagged === 0}>
                            {tagging ? (
                                <Loader2 className="h-3 w-3 mr-1.5 animate-spin" />
                            ) : (
                                <Sparkles className="h-3 w-3 mr-1.5" />
                            )}
                            {t('confessions.tagLlm')}
                        </Button>
                        <Button size="sm" variant="outline" onClick={handleTagForce} disabled={tagging}>
                            <Sparkles className="h-3 w-3 mr-1.5" />
                            {t('confessions.tagLlmForce')}
                        </Button>
                        <span className="text-xs text-muted-foreground">
                            {t('confessions.taggingSummary', {
                                total: sections.length,
                                untagged,
                                pendingReview,
                            })}
                        </span>
                    </div>
                )}
            </Card>

            {loading ? (
                <div className="flex items-center justify-center py-12">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
            ) : sections.length === 0 ? (
                <Card className="p-8 text-center">
                    <p className="text-muted-foreground">{t('confessions.noSections')}</p>
                    <p className="text-xs text-muted-foreground mt-2">{t('confessions.pendingHint')}</p>
                </Card>
            ) : (
                <>
                <div className="flex items-center gap-2 mb-4 flex-wrap">
                    {FILTROS_DE_SECCIONES.map((f) => (
                        <Button
                            key={f}
                            size="sm"
                            variant={filtro === f ? 'default' : 'outline'}
                            onClick={() => setFiltro(f)}
                        >
                            {t(`confessions.sectionFilter.${f}`)}
                            <span className="ml-1.5 tabular-nums opacity-80">
                                {filtrarSecciones(sections, f).length}
                            </span>
                        </Button>
                    ))}
                    {aprobablesVisibles.length > 0 && (
                        <Button
                            size="sm"
                            variant="secondary"
                            className="ml-auto"
                            onClick={handleApproveVisible}
                            disabled={approving || tagging}
                        >
                            {approving ? (
                                <Loader2 className="h-3 w-3 mr-1.5 animate-spin" />
                            ) : (
                                <CheckCircle2 className="h-3 w-3 mr-1.5" />
                            )}
                            {t('confessions.approveVisible', { count: aprobablesVisibles.length })}
                        </Button>
                    )}
                </div>
                {visibles.length === 0 ? (
                    <Card className="p-8 text-center">
                        <p className="text-muted-foreground">{t('confessions.noSectionsInFilter')}</p>
                    </Card>
                ) : (
                <div className="space-y-3">
                    {visibles.map((s) => (
                        <SectionRow
                            key={s.sectionId}
                            section={s}
                            confessionId={confession.id}
                            onChanged={refreshSections}
                        />
                    ))}
                </div>
                )}
                </>
            )}

            {confirmDialog}
        </div>
    );
}
