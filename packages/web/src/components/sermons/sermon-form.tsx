import { useState, useRef, useEffect, useMemo, useDeferredValue } from 'react';
import { Button } from '@/components/ui/button';
import { useTranslation } from 'react-i18next';
import { SermonPreview } from './SermonPreview';
import { SermonSettingsSheet } from './SermonSettingsSheet';
import { RichSermonEditor } from '@/components/ui/RichSermonEditor';
import { Save, Eye, PenLine, User, ArrowLeft, BookOpen, Lightbulb } from 'lucide-react';
import { suggestSermonPassage } from '@dosfilos/domain';
import { TagInput } from './tag-input';
import { cn } from '@/lib/utils';
import { formatDistanceToNow } from 'date-fns';
import { es, enUS } from 'date-fns/locale';
import { hasUnsavedChanges, sermonFormValues, type SermonFormValues } from './sermonFormState';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';

export type SermonFormData = {
  title: string;
  /** `null` = el pastor lo vació (se borra al guardar). */
  category?: string | null;
  content: string;
  bibleReferences: string[];
  tags: string[];
  authorName?: string | null;
  status: 'working' | 'draft' | 'published' | 'archived';
};

interface SermonFormProps {
  /** Lo guardado: contra esto se mide «sin guardar». */
  defaultValues?: Partial<SermonFormData>;
  /** Lo que se muestra al abrir, si no es lo guardado (un borrador recuperado). */
  restoredValues?: Partial<SermonFormData>;
  /**
   * `false` = no se guardó (error o conflicto): lo escrito sigue «sin guardar».
   * Cualquier otro resultado cuenta como guardado.
   */
  onSubmit: (data: SermonFormData) => void | boolean | Promise<void | boolean>;
  /** Cada cambio, con si difiere de lo guardado (para el borrador local). */
  onValuesChange?: (values: SermonFormData, dirty: boolean) => void;
  /** Cuándo se guardó por última vez, para «Guardado hace 2 min». */
  lastSavedAt?: Date | null;
  /** La página guarda un borrador local de lo no guardado (cambia el aviso al salir). */
  keepsLocalDraft?: boolean;
  submitLabel?: string;
  loading?: boolean;
  onBack?: () => void;
  /** Extra actions rendered inline in the toolbar's right group (e.g. the tutor toggle). */
  headerActions?: React.ReactNode;
  /**
   * Los estados que el selector ofrece (`sermonStatusActionTo` del dominio).
   * Sin esto, solo el guardado: un sermón nuevo nace borrador y se publica
   * después, con las revisiones.
   */
  statusOptions?: ReadonlyArray<SermonFormData['status']>;
}

import TextareaAutosize from 'react-textarea-autosize';
import { SermonStatusChip } from './SermonStatusChip';

export function SermonForm({
  defaultValues,
  restoredValues,
  onSubmit,
  onValuesChange,
  lastSavedAt,
  keepsLocalDraft = false,
  submitLabel = 'Guardar',
  loading = false,
  onBack,
  headerActions,
  statusOptions,
}: SermonFormProps) {
  const { t } = useTranslation('sermonDetail');
  const { t: tSermons } = useTranslation('sermons');
  
  // Use localized label if default, otherwise respect prop
  const resolvedSubmitLabel = submitLabel === 'Guardar' ? t('form.save') : submitLabel;

  // Form State. Se muestra lo recuperado si lo hay; se compara con lo guardado.
  const inicial = useMemo(() => sermonFormValues(restoredValues ?? defaultValues), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [guardado, setGuardado] = useState<SermonFormValues>(() => sermonFormValues(defaultValues));
  const [title, setTitle] = useState(inicial.title);
  const [category, setCategory] = useState(inicial.category);
  const [content, setContent] = useState(inicial.content);
  const [bibleReferences, setBibleReferences] = useState<string[]>(inicial.bibleReferences);
  const [tags, setTags] = useState<string[]>(inicial.tags);
  const [authorName, setAuthorName] = useState(inicial.authorName);
  const [status, setStatus] = useState<'working' | 'draft' | 'published' | 'archived'>(inicial.status);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // UI State
  const [viewMode, setViewMode] = useState<'write' | 'preview'>('write');
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const { i18n } = useTranslation();

  // El pasaje que se propone si falta (fase 4). Diferido: no relee el texto
  // entero en cada tecla.
  const contenidoDiferido = useDeferredValue(content);
  const sugerido = useMemo(
    () => (bibleReferences.length === 0 ? suggestSermonPassage({ title, content: contenidoDiferido }) : null),
    [bibleReferences.length, title, contenidoDiferido],
  );
  const actual: SermonFormValues = { title, category, content, bibleReferences, tags, authorName, status };
  const dirty = hasUnsavedChanges(actual, guardado);

  // El editor reescribe el texto al cargarlo (espacios, viñetas). Eso no es
  // una edición: lo guardado pasa a ser el texto ya normalizado, si el pastor
  // no había tocado nada todavía.
  const handleContentChange = (markdown: string, initialNormalize?: boolean) => {
    if (initialNormalize) {
      setGuardado((g) => (g.content === content ? { ...g, content: markdown } : g));
    }
    setContent(markdown);
  };

  const onValuesChangeRef = useRef(onValuesChange);
  onValuesChangeRef.current = onValuesChange;
  useEffect(() => {
    onValuesChangeRef.current?.(
      { title, category: category || null, content, bibleReferences, tags, authorName: authorName || null, status },
      dirty,
    );
  }, [title, category, content, bibleReferences, tags, authorName, status, dirty]);

  // «Guardado hace 2 min» se refresca solo.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const handleSubmit = async (e?: React.FormEvent): Promise<boolean> => {
    if (e) e.preventDefault();
    
    // Simple validation
    const newErrors: Record<string, string> = {};
    
    if (!title || title.length < 5) {
      newErrors.title = t('form.titleError');
    }
    
    if (!content || content.trim().length === 0) {
      newErrors.content = t('form.contentError');
    }
    
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return false;
    }
    
    setErrors({});

    const enviado = actual;
    const resultado = await onSubmit({
      title,
      category: category || null,
      content,
      bibleReferences,
      tags,
      authorName: authorName || null,
      status,
    });
    // Lo enviado pasa a ser lo guardado; si el pastor siguió escribiendo
    // mientras se guardaba, eso queda «sin guardar».
    if (resultado === false) return false;
    setGuardado(enviado);
    return true;
  };

  // ⌘S / Ctrl+S guarda (y no abre el «Guardar página» del navegador).
  const submitRef = useRef(handleSubmit);
  submitRef.current = handleSubmit;
  const loadingRef = useRef(loading);
  loadingRef.current = loading;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!loadingRef.current) void submitRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const { confirmLeave, dialog: avisoSalir } = useUnsavedChangesGuard(dirty, {
    keepsLocalDraft,
    onSave: async () => {
      // Ya hay un guardado en curso: otro saldría con lo viejo (y en sermón
      // nuevo crearía dos). Se queda; el pastor reintenta.
      if (loadingRef.current) return false;
      // Elegir «Publicado» abre la revisión de posturas contrarias: salir en
      // medio dejaría el sermón sin publicar creyendo que sí (revisión
      // adversarial). Se guarda y se queda para terminar la revisión.
      const publica = status === 'published' && guardado.status !== 'published';
      const ok = await submitRef.current();
      return ok && !publica;
    },
  });

  const dateLocale = i18n.language?.startsWith('en') ? enUS : es;
  const estadoGuardado = loading
    ? t('form.saveState.saving')
    : dirty
      ? t('form.saveState.unsaved')
      : lastSavedAt
        ? t('form.saveState.saved', { when: formatDistanceToNow(lastSavedAt, { addSuffix: true, locale: dateLocale }) })
        : null;

  return (
    <div className="flex flex-col h-[calc(100vh-200px)] min-h-[600px] bg-background">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 py-2.5 border-b mb-6 bg-background sticky top-0 z-10 px-4 sm:px-6 lg:px-8">
        {/* Left: back + view switcher */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {onBack && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => confirmLeave(onBack)}
              title={t('actions.back')}
              aria-label={t('actions.back')}
              className="shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
          )}

          <div className="flex items-center gap-1 bg-muted/40 p-1 rounded-lg">
            <Button
              variant={viewMode === 'write' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('write')}
              className="gap-2 text-xs h-8"
            >
              <PenLine className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('form.write', 'Escribir')}</span>
            </Button>
            <Button
              variant={viewMode === 'preview' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('preview')}
              className="gap-2 text-xs h-8"
            >
              <Eye className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('form.preview', 'Vista Previa')}</span>
            </Button>
          </div>
        </div>

        {/* Right: status + actions, all on one row */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <SermonStatusChip status={status} className="hidden md:inline-flex" />

          {headerActions}

          <div className="h-5 w-px bg-border mx-0.5 hidden sm:block" />

          <SermonSettingsSheet
            category={category}
            setCategory={setCategory}
            authorName={authorName}
            setAuthorName={setAuthorName}
            tags={tags}
            setTags={setTags}
            status={status}
            setStatus={setStatus}
            statusOptions={statusOptions ?? [guardado.status]}
            loading={loading}
          />

          {estadoGuardado && (
            <span
              // Solo se anuncia «Sin guardar» / «Guardando…»; «Guardado hace N
              // min» cambia solo y no debe leerse en voz alta cada minuto.
              role={dirty || loading ? 'status' : undefined}
              aria-live={dirty || loading ? 'polite' : 'off'}
              data-testid="sermon-save-state"
              className={cn(
                'flex items-center gap-1.5 text-xs whitespace-nowrap',
                dirty && !loading ? 'text-warning-subtle-foreground font-medium' : 'text-muted-foreground',
              )}
            >
              {dirty && !loading && <span className="h-1.5 w-1.5 rounded-full bg-warning" aria-hidden />}
              {estadoGuardado}
            </span>
          )}

          <Button
            onClick={() => handleSubmit()}
            disabled={loading}
            size="sm"
            className="gap-2 h-8"
            title={t('form.saveShortcut')}
          >
            <Save className="h-4 w-4" />
            {loading ? t('form.saving') : resolvedSubmitLabel}
          </Button>
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto pl-1 pr-4"> {/* Added padding-right for scrollbar */}
        <div className="max-w-3xl mx-auto pb-20">
          
          {viewMode === 'write' ? (
            <div className="space-y-6 animate-in fade-in duration-500">
               {/* Header Area: Title & Meta */}
               <div className="space-y-4 mb-8">
                  <TextareaAutosize
                    ref={titleRef}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Título del Sermón..."
                    className="w-full resize-none border-none bg-transparent text-4xl font-serif font-bold placeholder:text-muted-foreground/40 focus:outline-none focus:ring-0 px-0 py-2 leading-snug overflow-hidden"
                    minRows={1}
                  />
                  
                  <div className="flex items-center gap-6 text-muted-foreground text-sm">
                    <div className="flex items-center gap-2">
                        <User className="h-4 w-4" />
                        <input 
                            value={authorName} 
                            onChange={(e) => setAuthorName(e.target.value)} 
                            placeholder="Agregar autor..."
                            className="bg-transparent border-none focus:outline-none focus:ring-0 placeholder:text-muted-foreground/50 w-40"
                        />
                    </div>
                  </div>

                  {/* El pasaje, a la vista (fase 4, pedido del fundador): estaba
                      escondido en el engranaje. Si falta, se propone el que
                      aparece en el título o en la lectura; nunca se pone solo.
                      Antes aquí iba la fecha de HOY, que no era la del sermón. */}
                  <div className="space-y-1.5" data-testid="sermon-form-passage">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <BookOpen className="h-4 w-4" aria-hidden />
                      <span id="sermon-form-passage-label">{t('form.bibleRefs')}</span>
                    </div>
                    <TagInput tags={bibleReferences} onChange={setBibleReferences} placeholder={t('form.bibleRefsPlaceholder')} disabled={loading} />
                    {bibleReferences.length === 0 && sugerido && (
                      <button
                        type="button"
                        onClick={() => setBibleReferences([sugerido])}
                        className="inline-flex items-center gap-1.5 rounded-full border border-info/30 bg-info-subtle px-2.5 py-1 text-xs font-medium text-info-subtle-foreground hover:border-info/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        data-testid="sermon-form-passage-suggestion"
                      >
                        <Lightbulb className="h-3 w-3" aria-hidden />
                        {tSermons('passage.useSuggestion', { passage: sugerido })}
                      </button>
                    )}
                  </div>
                  
                  {errors.title && (
                    <p className="text-destructive text-sm">{errors.title}</p>
                  )}
               </div>
               
               <div className="min-h-[500px]">
                 <RichSermonEditor
                    markdown={content}
                    onChange={handleContentChange}
                    placeholder={t('form.contentPlaceholder')}
                    className="w-full min-h-[500px]"
                  />
                  {errors.content && (
                    <p className="text-destructive text-sm mt-2">{errors.content}</p>
                  )}
               </div>
            </div>
          ) : (
            <div className="animate-in fade-in duration-500 min-h-screen bg-white rounded-lg shadow-sm border p-8 md:p-12">
               <SermonPreview
                  title={title || 'Sin Título'}
                  content={content}
                  authorName={authorName}
                  date={new Date()}
                  bibleReferences={bibleReferences}
                  tags={tags}
                  category={category}
                  status={status}
                />
            </div>
          )}
        </div>
      </div>
      {avisoSalir}
    </div>
  );
}
