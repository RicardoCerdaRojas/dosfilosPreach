import { SermonEditConflictError, sermonEditConflicts, sermonEditableSnapshot, sermonPrintAuthor, sermonStatusActions, sermonStatusAfter, sermonStatusActionTo, type SermonEditableField } from '@dosfilos/domain';
import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { SermonForm, SermonFormData } from '@/components/sermons/sermon-form';
import { SermonScheduleControl } from '@/components/sermons/SermonScheduleControl';
import { useSermon, useSermonStatusAction, useUpdateSermon } from '@/hooks/use-sermons';
import { useSermonPublishFlow } from '@/hooks/useSermonPublishFlow';
import { useFirebase } from '@/context/firebase-context';
import { useSermonLocalDraft } from './hooks/useSermonLocalDraft';
import { format } from 'date-fns';
import { es, enUS } from 'date-fns/locale';
import { SermonPublishDialogs } from '@/components/sermons/SermonPublishDialogs';
import type { SermonEntity } from '@dosfilos/domain';
import { SermonTutorPanel } from '@/components/sermons/tutor/SermonTutorPanel';
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@/components/ui/resizable';
import { useDefaultLayout } from 'react-resizable-panels';
import { GraduationCap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from 'react-i18next';

export function SermonEditPage() {
  const { t, i18n } = useTranslation('sermonDetail');
  const { user } = useFirebase();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { sermon: cargado, loading: loadingSermon } = useSermon(id, { fresh: true });
  const { updateSermon, loading: updating } = useUpdateSermon();
  const { run: cambiarEstado, loading: cambiandoEstado } = useSermonStatusAction();
  // Lo último guardado desde aquí, mientras la revisión decide si se publica.
  const [guardado, setGuardado] = useState<SermonEntity | null>(null);
  const sermon = guardado ?? cargado;
  // Lo escrito y no guardado queda en este navegador; al abrir se ofrece recuperarlo.
  const borrador = useSermonLocalDraft(user?.uid, cargado);
  // Volver a montar el formulario con lo guardado: si el pastor cancela la
  // revisión, el selector no puede seguir diciendo «Publicado».
  const [formKey, setFormKey] = useState(0);
  const publishFlow = useSermonPublishFlow({
    // Lo guardado, ya publicado. Sin volver a leer: si esa lectura fallara,
    // el formulario volvería al sermón de antes de las ediciones y el próximo
    // «Guardar» lo pisaría (revisión adversarial).
    onPublished: () => {
      setGuardado((g) => (g ? g.publish() : g));
      setFormKey((k) => k + 1);
    },
  });

  // The tutor panel is available for every sermon. It auto-opens once for
  // sermons that already carry a study conversation (origin or a previous
  // editor session); for the rest it stays closed until the pastor opens it.
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const autoOpenedRef = useRef(false);

  useEffect(() => {
    if (autoOpenedRef.current || !sermon) return;
    autoOpenedRef.current = true;
    if (sermon.sourceFacultySessionId || sermon.tutorSessionId) setIsPanelOpen(true);
  }, [sermon]);

  // Persist the editor/tutor split width across sessions via localStorage.
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: 'sermon-editor-tutor',
    panelIds: ['editor', 'tutor'],
    storage: typeof window !== 'undefined' ? window.localStorage : undefined,
  });

  // Guardar chocó con otra versión (otra pestaña, la tablet): se pregunta.
  const [conflicto, setConflicto] = useState<{ fields: SermonEditableField[]; current: SermonEntity; data: SermonFormData } | null>(null);

  const handleSubmit = async (data: SermonFormData, opts: { force?: boolean } = {}): Promise<boolean> => {
    if (!id || !sermon) return false;
    // Cambiar el estado en Detalles es pedir una acción de la tabla del
    // dominio. «Publicado» es PUBLICAR: pasa por la misma revisión que el botón
    // «Publicar» (posturas contrarias, citas) y deja la fecha de publicación.
    // Volver a borrador, archivar y desarchivar van después de guardar el
    // texto. Lo demás se guarda con el estado de antes (el servicio no cambia
    // el estado al guardar).
    const accion = data.status !== sermon.status ? sermonStatusActionTo(sermon, data.status) : null;
    const quierePublicar = accion === 'publish';
    let actualizado: SermonEntity;
    const enviado = data.status !== sermon.status ? { ...data, status: sermon.status } : data;
    try {
      actualizado = await updateSermon(
        id,
        enviado,
        // Lo que había al abrir (o al último guardado de aquí; o, si se
        // recuperó un borrador, lo que había cuando se escribió). Con eso se
        // manda solo lo que el pastor cambió, y un campo que cambió en los dos
        // lados no se pisa sin preguntar.
        { expected: borrador.expected ?? sermonEditableSnapshot(sermon), force: opts.force },
      );
    } catch (err) {
      if (err instanceof SermonEditConflictError) {
        setConflicto({ fields: err.fields, current: err.current as SermonEntity, data });
      }
      return false; // Lo escrito sigue «sin guardar» (los demás errores ya avisaron con un toast).
    }
    setGuardado(actualizado);
    borrador.onSaved(actualizado);
    if (accion && accion !== 'publish') {
      try {
        actualizado = await cambiarEstado(id, accion);
      } catch {
        // El texto quedó guardado; el estado no. El selector vuelve al guardado.
        setFormKey((k) => k + 1);
        return true;
      }
      setGuardado(actualizado);
      borrador.onSaved(actualizado);
      setFormKey((k) => k + 1);
      return true;
    }
    // Si el servidor aportó algo que el pastor no tocó (otra pestaña cambió el
    // título, o se publicó), el formulario lo muestra: si no, el próximo
    // guardado lo vería como «lo cambié yo» y lo pisaría. Un estado elegido
    // que la tabla no permite también vuelve al guardado.
    if (!quierePublicar && (sermonEditConflicts(sermonEditableSnapshot(actualizado), enviado).length > 0 || data.status !== sermon.status)) {
      setFormKey((k) => k + 1);
    }
    if (!quierePublicar) return true;
    setFormKey((k) => k + 1);
    await publishFlow.publish(actualizado);
    return true;
  };

  // El selector de estado ofrece el guardado y los que permite la tabla.
  const opcionesEstado = sermon
    ? [sermon.status, ...sermonStatusActions(sermon.status).map((a) => sermonStatusAfter(sermon, a))]
    : undefined;

  if (loadingSermon) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center space-y-4">
          <div className="h-8 w-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-muted-foreground">{t('loading')}</p>
        </div>
      </div>
    );
  }

  if (!sermon) {
    return (
      <div className="flex flex-col items-center justify-center h-96 space-y-4">
        <h2 className="text-2xl font-semibold">{t('notFound.title')}</h2>
        <Button onClick={() => navigate('/dashboard/sermons')}>
          {t('notFound.button')}
        </Button>
      </div>
    );
  }

  const tutorToggle = (
    <Button
      variant="outline"
      size="sm"
      onClick={() => setIsPanelOpen(prev => !prev)}
      className={cn(
        'gap-2 text-xs font-semibold transition-colors h-8',
        isPanelOpen
          ? 'border-info/40 text-info hover:bg-info/10'
          : 'text-muted-foreground'
      )}
      title={isPanelOpen ? t('tutorPanel.toggleClose') : t('tutorPanel.toggleOpen')}
    >
      <GraduationCap className="w-3.5 h-3.5" />
      <span className="hidden lg:inline">
        {isPanelOpen ? t('tutorPanel.toggleClose') : t('tutorPanel.toggleOpen')}
      </span>
    </Button>
  );

  // Mientras busca posturas contrarias (más de 8 s) el formulario no se toca:
  // lo que se escribiera ahí se perdería al volver a montarlo con lo publicado.
  // Y mientras la franja del borrador espera decisión: escribir ignorándola
  // dejaría a «Recuperar» pisando lo nuevo.
  const bloqueado = publishFlow.busy || borrador.blocking;
  const formNode = (
    <div className="h-full flex flex-col">
    {borrador.pending && (
      // Fuera de la zona quieta: es lo único que se puede tocar mientras espera.
      <div
        role="region"
        aria-labelledby="sermon-draft-banner-msg"
        data-testid="sermon-draft-banner"
        className="mx-4 sm:mx-6 lg:mx-8 mt-3 flex flex-wrap items-center gap-3 rounded-md border border-warning/30 bg-warning-subtle px-4 py-3 text-sm text-warning-subtle-foreground"
      >
        <span id="sermon-draft-banner-msg" className="flex-1 min-w-[14rem]">
          {t('draftBanner.message', {
            when: format(borrador.pending.savedAt, "d MMM, HH:mm", { locale: i18n.language?.startsWith('en') ? enUS : es }),
          })}
          {borrador.pending.changedSince && <> {t('draftBanner.changedSince')}</>}
        </span>
        <Button size="sm" onClick={() => { borrador.recover(); setFormKey((k) => k + 1); }}>
          {t('draftBanner.recover')}
        </Button>
        <Button size="sm" variant="ghost" onClick={borrador.discard}>
          {t('draftBanner.discard')}
        </Button>
      </div>
    )}
    <div
      className={cn('flex-1 min-h-0', bloqueado && 'opacity-60', publishFlow.busy && 'cursor-wait')}
      aria-busy={publishFlow.busy}
      {...(bloqueado ? { inert: '' } : {})}
    >
    <SermonForm
      key={formKey}
      // Un borrador local recupera el TEXTO, no el estado: el estado se cambia
      // con su acción, y un «Borrador» viejo guardado en el navegador no debe
      // despublicar un sermón que se publicó después (revisión de la fase 2).
      restoredValues={borrador.restored ? { ...borrador.restored, status: sermon.status } : undefined}
      onValuesChange={borrador.onValuesChange}
      keepsLocalDraft
      defaultValues={{
        title: sermon.title,
        category: sermon.category,
        content: sermon.content,
        bibleReferences: sermon.bibleReferences,
        tags: sermon.tags,
        // El relleno de fábrica «Pastor» se muestra vacío: si el pastor borró
        // el autor, al reabrir no reaparece (revisión adversarial 2026-11-30).
        authorName: sermonPrintAuthor(sermon.authorName) ?? '',
        status: sermon.status,
      }}
      onSubmit={handleSubmit}
      lastSavedAt={sermon.updatedAt}
      submitLabel={t('form.save')}
      loading={updating || cambiandoEstado || publishFlow.busy}
      statusOptions={opcionesEstado}
      onBack={() => navigate(`/dashboard/sermons/${id}`)}
      headerActions={<>
        {/* La fecha se guarda sola, aparte del formulario (fase 3.1): no choca con lo que se esté escribiendo. */}
        {/* La fecha sale de lo LEÍDO (la caché se actualiza al guardarla); lo
            guardado desde el formulario no la trae al día (revisión). */}
        <SermonScheduleControl sermonId={sermon.id} scheduledDate={(cargado ?? sermon).scheduledDate} className="hidden md:inline-flex" />
        {tutorToggle}
      </>}
    />
    </div>
    </div>
  );

  return (
    <div className="flex h-full overflow-hidden">
      {isPanelOpen ? (
        // Resizable split: drag the handle to size the tutor panel. The chosen
        // width is saved to localStorage and restored on the next visit.
        <ResizablePanelGroup
          orientation="horizontal"
          defaultLayout={defaultLayout}
          onLayoutChanged={onLayoutChanged}
          className="h-full w-full"
        >
          <ResizablePanel id="editor" defaultSize={68} minSize={40}>
            <div className="h-full overflow-y-auto">{formNode}</div>
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel id="tutor" defaultSize={32} minSize={22}>
            <div className="h-full overflow-hidden">
              <SermonTutorPanel sermon={sermon} onClose={() => setIsPanelOpen(false)} />
            </div>
          </ResizablePanel>
        </ResizablePanelGroup>
      ) : (
        <div className="flex-1 min-w-0 overflow-y-auto">{formNode}</div>
      )}
      <SermonPublishDialogs flow={publishFlow} />

      <AlertDialog open={!!conflicto} onOpenChange={(open) => { if (!open && !updating) setConflicto(null); }}>
        <AlertDialogContent data-testid="sermon-conflict-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('conflict.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('conflict.description', {
                fields: (conflicto?.fields ?? []).map((f) => t(`conflict.fields.${f}`)).join(', '),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={updating}>{t('conflict.keepEditing')}</AlertDialogCancel>
            <Button
              variant="outline"
              disabled={updating}
              onClick={() => {
                if (!conflicto) return;
                // Lo mío queda en este navegador, para recuperarlo si hace falta.
                borrador.stash(conflicto.data, conflicto.current);
                setGuardado(conflicto.current);
                setFormKey((k) => k + 1);
                setConflicto(null);
              }}
            >
              {t('conflict.showTheirs')}
            </Button>
            <Button
              disabled={updating}
              onClick={async () => {
                if (!conflicto) return;
                const ok = await handleSubmit(conflicto.data, { force: true });
                if (ok) {
                  setConflicto(null);
                  setFormKey((k) => k + 1);
                }
              }}
            >
              {t('conflict.keepMine')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
