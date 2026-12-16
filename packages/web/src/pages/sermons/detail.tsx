import { Navigate, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { useEffect, useRef, useState, type UIEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { seriesService } from '@dosfilos/application';
import { etiquetasVisibles, sermonPrintAuthor, storedDay, type SermonPrintOptions, type SermonSeriesEntity } from '@dosfilos/domain';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { useSidebar } from '@/components/ui/sidebar';
import { Button } from '@/components/ui/button';
import { SermonAnnotator } from '@/components/sermons/SermonAnnotator';
import { SermonPreview } from '@/components/sermons/SermonPreview';
import { SermonRepurposeSection } from '@/components/sermons/SermonRepurposeSection';
import { SermonBibliographySection } from '@/components/sermons/SermonBibliographySection';
import { SermonAuthorshipSection } from '@/components/sermons/SermonAuthorshipSection';
import { SermonAttributionsSection } from '@/components/sermons/SermonAttributionsSection';
import { PastoralSeedAuditPanel } from '@/components/sermons/PastoralSeedAuditPanel';
import { FidelityReviewPanel } from '@/components/sermons/FidelityReviewPanel';
import { useFirebase } from '@/context/firebase-context';
import { useSermon, useSermonFamily, useDeleteSermon, useSermonStatusAction } from '@/hooks/use-sermons';
import { useSermonPublishFlow } from '@/hooks/useSermonPublishFlow';
import { formatSermonDayLong } from '@/lib/sermonDates';
import { cn } from '@/lib/utils';
import { useCreateVersionFlow } from './hooks/useCreateVersionFlow';
import { useSermonDetailActions } from './hooks/useSermonDetailActions';
import { useSermonFontSize } from './hooks/useSermonFontSize';
import { SermonVersionBanner } from './components/detail/SermonVersionBanner';
import { SermonDetailMeta } from './components/detail/SermonDetailMeta';
import { SermonDetailToolbar } from './components/detail/SermonDetailToolbar';
import { SermonDetailDialogs, type SermonDetailDialog } from './components/detail/SermonDetailDialogs';

/**
 * Guardián de la ruta: un id que es el marcador de la ruta (`:id`) vuelve a la
 * lista. Antes el `return` estaba ANTES de ~30 hooks del detalle (viola las
 * reglas de hooks) y llamaba `navigate` durante el render.
 */
export function SermonDetailPage() {
  const { id } = useParams<{ id: string }>();
  if (!id || id.startsWith(':')) return <Navigate to="/dashboard/sermons" replace />;
  return <SermonDetail key={id} id={id} />;
}

/**
 * El detalle de un sermón (fase 4: «se lee como manuscrito»). La página solo
 * compone: la barra, el manuscrito y los paneles; las acciones viven en
 * `useSermonDetailActions` y los diálogos en `SermonDetailDialogs`.
 */
function SermonDetail({ id }: { id: string }) {
  const { t, i18n } = useTranslation('sermonDetail');
  const navigate = useNavigate();
  const { user } = useFirebase();

  const { sermon, loading, fresh, mutate } = useSermon(id);
  const { family } = useSermonFamily(sermon);
  const { deleteSermon, loading: deleting } = useDeleteSermon();
  const { run: cambiarEstado, loading: cambiandoEstado } = useSermonStatusAction();
  // Posturas contrarias (ADR-033) y después citas: el mismo camino que el editor.
  const publishFlow = useSermonPublishFlow({ onPublished: () => mutate() });
  // «Nueva versión» crea una versión editable (la misma acción que la lista) y la abre.
  const { setSermonToVersion, creating: creatingVersion, confirmCreateVersion } =
    useCreateVersionFlow((version) => navigate(`/dashboard/sermons/${version.id}`));
  const fidelityPanelRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const { open, setOpen, isMobile } = useSidebar();
  const [series, setSeries] = useState<SermonSeriesEntity | null>(null);
  const [dialog, setDialog] = useState<SermonDetailDialog>(null);
  const [scrolled, setScrolled] = useState(false);
  const font = useSermonFontSize();
  const [showAnnotations, setShowAnnotations] = useState(false);
  const prevShowAnnotations = useRef(showAnnotations);
  const prevOpen = useRef(open);

  // Las notas necesitan ancho: abrirlas cierra la barra lateral, y abrir la
  // barra lateral las cierra.
  useEffect(() => {
    if (prevShowAnnotations.current === showAnnotations) return;
    prevShowAnnotations.current = showAnnotations;
    if (!isMobile) setOpen(!showAnnotations);
  }, [showAnnotations, setOpen, isMobile]);
  useEffect(() => {
    if (prevOpen.current === open) return;
    prevOpen.current = open;
    if (open && showAnnotations && !isMobile) {
      setShowAnnotations(false);
      prevShowAnnotations.current = false;
    }
  }, [open, showAnnotations, isMobile]);

  useEffect(() => {
    // «Nueva versión» navega a la copia en la misma página: sin serie, no puede
    // quedar la del original (portada del PDF, historial).
    if (!sermon?.seriesId) {
      setSeries(null);
      return;
    }
    seriesService.getSeries(sermon.seriesId).then(setSeries).catch((e) => console.error('Error loading series:', e));
  }, [sermon?.seriesId]);

  // La portada nombra a quien predica: el nombre que escribió el pastor o, si
  // quedó el «Pastor» de fábrica, el de su cuenta.
  const opcionesDeImpresion = (): SermonPrintOptions => ({
    author: sermonPrintAuthor(sermon?.authorName, user?.displayName),
    series: series?.title ?? null,
  });
  const actions = useSermonDetailActions(sermon, opcionesDeImpresion, mutate);

  // La lista y el plan abren el detalle con la acción pedida: publicar pasa por
  // las revisiones (que necesitan el sermón entero) y compartir por su diálogo.
  const [params, setParams] = useSearchParams();
  const accionPedida = useRef(false);
  useEffect(() => {
    // Espera la lectura de este montaje: con la copia de la caché, publicar
    // podría revisar un texto o un estado viejos (revisión adversarial).
    if (!sermon || !fresh || accionPedida.current) return;
    const publicar = params.get('publicar') === '1';
    const compartir = params.get('compartir') === '1';
    if (!publicar && !compartir) return;
    accionPedida.current = true;
    const resto = new URLSearchParams(params);
    resto.delete('publicar');
    resto.delete('compartir');
    setParams(resto, { replace: true });
    if (publicar && sermon.status !== 'published') void publishFlow.publish(sermon);
    if (compartir) setDialog('share');
  }, [sermon, fresh, params, setParams, publishFlow]);

  const handleStatusAction = async (action: 'unpublish' | 'archive' | 'unarchive') => {
    try {
      await cambiarEstado(id, action);
    } catch {
      return; // El hook ya avisó.
    }
    mutate();
  };

  // El título fijo de la barra aparece cuando el del sermón quedó arriba. Antes
  // escuchaba el scroll de la ventana, que no se mueve: el que se desplaza es
  // el contenedor del sermón, y el título nunca aparecía.
  const onScroll = (e: UIEvent<HTMLDivElement>) => setScrolled(e.currentTarget.scrollTop > 220);

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center" role="status">
        <div className="space-y-4 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-muted-foreground">{t('loading')}</p>
        </div>
      </div>
    );
  }

  if (!sermon) {
    return (
      <div className="flex h-96 flex-col items-center justify-center space-y-4">
        <FileText className="h-16 w-16 text-muted-foreground" aria-hidden />
        <h2 className="text-2xl font-semibold">{t('notFound.title')}</h2>
        <Button onClick={() => navigate('/dashboard/sermons')}>{t('notFound.button')}</Button>
      </div>
    );
  }

  // La fecha de la cabecera es la de PREDICACIÓN (antes, la de la última
  // edición): predicado si se registró en o después de la fecha programada;
  // si no, para predicar (futura) o programado (pasada, sin registrar).
  const ultimaPredicacion = sermon.preachingHistory.reduce<Date | null>((u, l) => (l.date instanceof Date && (!u || l.date > u) ? l.date : u), null);
  const diaProgramado = storedDay(sermon.scheduledDate);
  const diaPredicado = storedDay(ultimaPredicacion);
  const programada = formatSermonDayLong(sermon.scheduledDate, i18n.language);
  const predicada = formatSermonDayLong(ultimaPredicacion, i18n.language);
  const fechaCabecera =
    diaPredicado && (!diaProgramado || diaPredicado >= diaProgramado)
      ? t('manuscript.preached', { date: predicada })
      : diaProgramado && diaProgramado >= storedDay(new Date())!
        ? t('manuscript.scheduled', { date: programada })
        : diaProgramado
          ? t('manuscript.scheduledPast', { date: programada })
          : null;

  const manuscrito = (
    <div className={cn('w-full space-y-8 p-4 sm:p-6 lg:p-8', showAnnotations ? 'max-w-none' : 'mx-auto max-w-4xl')}>
      {sermon.versionOf && <SermonVersionBanner sermonId={sermon.id} versionOf={sermon.versionOf} versionLabel={sermon.versionLabel} />}
      <SermonDetailMeta sermon={sermon} family={family} {...(user ? { userId: user.uid } : {})} seriesTitle={series?.title ?? null} />
      {!showAnnotations && !sermon.content?.trim() && !sermon.wizardProgress?.draft && (
        <div className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning-subtle p-4 sm:flex-row sm:items-center">
          <div className="flex-1">
            <p className="font-medium text-foreground">{t('noDraft.title')}</p>
            <p className="text-sm text-warning-subtle-foreground">{t('noDraft.body')}</p>
          </div>
          <Button onClick={() => navigate(`/dashboard/sermons/generate?id=${sermon.id}`)}>{t('noDraft.cta')}</Button>
        </div>
      )}
      <SermonPreview
        title={sermon.title}
        content={sermon.content}
        authorName={sermon.authorName}
        // «Serie expositiva — Jonás» ya dice «serie»: no se repite («SERIE · SERIE…», visto por el fundador).
        eyebrow={series?.title ? (/^serie\b/i.test(series.title.trim()) ? series.title : t('manuscript.seriesEyebrow', { title: series.title })) : null}
        dateLabel={fechaCabecera}
        bibleReferences={sermon.bibleReferences}
        tags={etiquetasVisibles(sermon.tags)}
        category={sermon.category}
        // Con las notas, 18: la tinta se guarda en coordenadas fijas y se dibujó a ese tamaño.
        fontSize={showAnnotations ? 18 : font.size}
        citationManifest={sermon.citationManifest}
      />
      {!showAnnotations && (
        <>
          <PastoralSeedAuditPanel sermonId={sermon.id} />
          <div ref={fidelityPanelRef}>
            <FidelityReviewPanel sermonId={sermon.id} report={sermon.fidelityReport} onReportUpdated={mutate} />
          </div>
          <SermonBibliographySection bibliography={sermon.bibliography} manifest={sermon.citationManifest} />
          {/* ADR-037 — cómo se armó. No se dibuja para los sermones
              anteriores al taller: sin registro no se dice nada. */}
          <SermonAuthorshipSection snapshot={sermon.authorshipSnapshot} liveElements={sermon.wizardProgress?.sectionElements} />
          <SermonAttributionsSection manifest={sermon.citationManifest} bibleReferences={sermon.bibleReferences} />
          <SermonRepurposeSection sermonId={sermon.id} sermonTitle={sermon.title} sermonStatus={sermon.status} />
        </>
      )}
    </div>
  );

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      <SermonDetailToolbar
        sermon={sermon}
        scrolled={scrolled}
        wide={showAnnotations}
        font={showAnnotations ? { ...font, size: 18, locked: true } : font}
        notes={{ open: showAnnotations, toggle: () => setShowAnnotations((v) => !v) }}
        busy={publishFlow.busy || cambiandoEstado || actions.exporting || creatingVersion}
        onEdit={() => navigate(`/dashboard/sermons/${sermon.id}/edit`)}
        onPublish={() => void publishFlow.publish(sermon)}
        onPreach={() => navigate(`/dashboard/sermons/${sermon.id}/preach`)}
        menu={{
          unpublish: () => void handleStatusAction('unpublish'),
          archive: () => void handleStatusAction('archive'),
          unarchive: () => void handleStatusAction('unarchive'),
          newVersion: () => {
            setSermonToVersion(sermon.id);
            setDialog('newVersion');
          },
          ...(user ? { linkPlan: () => setDialog('linkPlan') } : {}),
          logPreaching: () => setDialog('log'),
          history: () => setDialog('history'),
          share: () => setDialog('share'),
          ...(sermon.shareToken ? { viewPublic: () => window.open(`/share/${sermon.shareToken}`, '_blank', 'noopener') } : {}),
          exportPdf: () => void actions.exportPdf(),
          exportDocx: () => void actions.exportDocx(),
          delete: () => setDialog('delete'),
        }}
      />

      <div className="min-h-0 flex-1 overflow-hidden">
        {showAnnotations ? (
          <ResizablePanelGroup direction="horizontal" className="h-full">
            <ResizablePanel defaultSize={60} minSize={30}>
              <div ref={scrollRef} onScroll={onScroll} className="h-full w-full overflow-y-auto scroll-smooth pb-20 scrollbar-thin">
                {manuscrito}
              </div>
            </ResizablePanel>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize={40} minSize={20}>
              <div className="relative h-full overflow-hidden border-l bg-background">
                <SermonAnnotator sermonId={id} scrollContainerRef={scrollRef} />
              </div>
            </ResizablePanel>
          </ResizablePanelGroup>
        ) : (
          <div onScroll={onScroll} className="h-full w-full overflow-y-auto pb-20" data-testid="sermon-detail-scroll">
            {manuscrito}
          </div>
        )}
      </div>

      <SermonDetailDialogs
        sermon={sermon}
        userId={user?.uid}
        series={series}
        family={family ? [family.root, ...family.versions] : []}
        open={dialog}
        setOpen={setDialog}
        actions={actions}
        publishFlow={publishFlow}
        onReviewMarkers={() => fidelityPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
        deleting={deleting}
        onDelete={async () => {
          await deleteSermon(id);
          navigate('/dashboard/sermons');
        }}
        creatingVersion={creatingVersion}
        onCloseVersion={() => setSermonToVersion(null)}
        onConfirmVersion={confirmCreateVersion}
        onChanged={() => mutate()}
      />
    </div>
  );
}
