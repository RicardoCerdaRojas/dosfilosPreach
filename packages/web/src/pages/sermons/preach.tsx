import { useCallback, useEffect, useMemo, useRef, useState, type UIEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { extractSections } from '@dosfilos/domain';
import { sermonMarksService, sermonService } from '@dosfilos/application';
import { toast } from 'sonner';
import { useSermon, useInvalidateSermonList } from '@/hooks/use-sermons';
import { useSermonMarks } from '@/hooks/useSermonMarks';
import { useWakeLock } from '@/hooks/useWakeLock';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { SermonAnnotator } from '@/components/sermons/SermonAnnotator';
import { StudySessionPanel } from '@/components/sermons/StudySessionPanel';
import { BibleVerseDialog } from '@/components/sermons/BibleVerseDialog';
import { HighlightToolbar } from '@/components/preach/HighlightToolbar';
import { cn } from '@/lib/utils';
import { PreachingLogDialog } from './components/detail/PreachingLogDialog';
import { FloatingTimer } from './preach/FloatingTimer';
import { PreachManuscript } from './preach/PreachManuscript';
import { PreachToolbar } from './preach/PreachToolbar';
import { usePreachShortcuts } from './preach/usePreachShortcuts';
import { usePreachTimer } from './preach/usePreachTimer';

const LETRA_MIN = 16;
const LETRA_MAX = 60;

/**
 * El modo predicación (fase 5). La página solo compone: la barra, el texto,
 * los paneles y los diálogos. Lo nuevo:
 *  - cronómetro con el reloj (no se atrasa), atajos que no se disparan al
 *    escribir, pantalla siempre encendida, «no encontrado» (5.1);
 *  - al salir, si se predicó al menos un minuto, ofrece registrarlo con la
 *    duración del cronómetro (5.2);
 *  - duración y tamaño de letra guardados para ESTE sermón (5.3);
 *  - resaltados en la cuenta, los mismos de la tablet (5.4, D4).
 */
export function PreachModePage() {
    const { t } = useTranslation('sermonDetail');
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const invalidarLista = useInvalidateSermonList();
    const { sermon, loading } = useSermon(id);

    const [fontSize, setFontSize] = useState(24);
    const [showControls, setShowControls] = useState(true);
    const [showAnnotations, setShowAnnotations] = useState(false);
    const [showStudyPanel, setShowStudyPanel] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [isBlackout, setIsBlackout] = useState(false);
    const [scrollProgress, setScrollProgress] = useState(0);
    const [showTimerSettings, setShowTimerSettings] = useState(false);
    const [minutosEditados, setMinutosEditados] = useState('30');
    const [reference, setReference] = useState<string | null>(null);
    const [ofrecerRegistro, setOfrecerRegistro] = useState(false);

    const timer = usePreachTimer(30);
    useWakeLock(true);
    const manuscritoRef = useRef<HTMLDivElement>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const contenido = sermon?.content ?? '';
    const { marks, selection, addMark, removeMark, clearAll } = useSermonMarks(id, contenido, manuscritoRef);
    const secciones = useMemo(() => extractSections(contenido), [contenido]);

    // 5.3 — la duración y la letra que el pastor eligió para ESTE sermón.
    const preferenciasCargadas = useRef(false);
    useEffect(() => {
        if (!id) return;
        let vivo = true;
        sermonMarksService
            .getPreachSettings(id)
            .then((p) => {
                if (!vivo) return;
                if (p.fontSize) setFontSize(Math.min(LETRA_MAX, Math.max(LETRA_MIN, p.fontSize)));
                // Solo si el cronómetro no arrancó: no se le cambia la cuenta al pastor.
                if (p.targetMinutes && !timer.running && timer.elapsedSeconds === 0) timer.setTargetMinutes(p.targetMinutes);
            })
            .catch(() => undefined)
            .finally(() => {
                preferenciasCargadas.current = true;
            });
        return () => {
            vivo = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir el sermón.
    }, [id]);

    const guardarPreferencias = useRef<ReturnType<typeof setTimeout>>();
    const cambiarLetra = useCallback(
        (delta: number) => {
            setFontSize((s) => {
                const n = Math.min(LETRA_MAX, Math.max(LETRA_MIN, s + delta));
                if (id && preferenciasCargadas.current) {
                    clearTimeout(guardarPreferencias.current);
                    guardarPreferencias.current = setTimeout(() => void sermonMarksService.savePreachSettings(id, { fontSize: n }).catch(() => undefined), 800);
                }
                return n;
            });
        },
        [id],
    );

    const enterFullscreen = async () => {
        try {
            await document.documentElement.requestFullscreen();
        } catch (err) {
            console.error('Error entering fullscreen:', err);
        }
    };
    const exitFullscreen = async () => {
        try {
            if (document.fullscreenElement) await document.exitFullscreen();
        } catch (err) {
            console.error('Error exiting fullscreen:', err);
        }
    };
    useEffect(() => {
        const alCambiar = () => setIsFullscreen(!!document.fullscreenElement);
        document.addEventListener('fullscreenchange', alCambiar);
        return () => document.removeEventListener('fullscreenchange', alCambiar);
    }, []);

    const atajos = useMemo(
        () => ({
            blackout: () => setIsBlackout((v) => !v),
            fullscreen: () => void (document.fullscreenElement ? exitFullscreen() : enterFullscreen()),
            escape: () => {
                setIsBlackout(false);
                if (document.fullscreenElement) void exitFullscreen();
            },
        }),
        [],
    );
    usePreachShortcuts(atajos);

    // El progreso es el del contenedor que se desplaza (antes escuchaba la
    // ventana, que no se mueve: la barra nunca avanzaba).
    const onScroll = (e: UIEvent<HTMLDivElement>) => {
        const el = e.currentTarget;
        const max = el.scrollHeight - el.clientHeight;
        setScrollProgress(max > 0 ? Math.min(100, Math.max(0, (el.scrollTop / max) * 100)) : 0);
    };

    // 5.2 — al salir, si se predicó (al menos un minuto en el cronómetro), se ofrece registrar.
    const salir = () => {
        if (timer.elapsedSeconds >= 60) {
            timer.pause();
            setOfrecerRegistro(true);
            return;
        }
        navigate(`/dashboard/sermons/${id}`);
    };

    if (loading) {
        return <div className="flex h-screen items-center justify-center" role="status">{t('preachMode.loading')}</div>;
    }
    if (!sermon) {
        return (
            <div className="flex h-screen flex-col items-center justify-center gap-4" data-testid="preach-not-found">
                <FileText className="h-14 w-14 text-muted-foreground" aria-hidden />
                <h2 className="text-2xl font-semibold">{t('notFound.title')}</h2>
                <Button onClick={() => navigate('/dashboard/sermons')}>{t('notFound.button')}</Button>
            </div>
        );
    }

    const manuscrito = (
        <PreachManuscript
            ref={manuscritoRef}
            title={sermon.title}
            bibleReferences={sermon.bibleReferences}
            content={sermon.content}
            marks={marks}
            fontSize={fontSize}
            onRemoveMark={(markId) => void removeMark(markId)}
            onOpenReference={setReference}
        />
    );

    return (
        <div className={cn('flex h-full flex-col bg-background text-foreground', showAnnotations ? 'overflow-hidden' : 'overflow-y-auto')}>
            <PreachToolbar
                title={sermon.title}
                visible={showControls}
                sections={secciones}
                onJump={(slug) => document.getElementById(`preach-section-${slug}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                timer={{
                    timeLeft: timer.timeLeft,
                    running: timer.running,
                    toggle: timer.toggle,
                    reset: timer.reset,
                    openSettings: () => {
                        setMinutosEditados(String(timer.targetMinutes));
                        setShowTimerSettings(true);
                    },
                }}
                fontSize={fontSize}
                onFont={cambiarLetra}
                fullscreen={{ on: isFullscreen, toggle: atajos.fullscreen }}
                marksCount={marks.length}
                onClearMarks={() => void clearAll()}
                notes={{ on: showAnnotations, toggle: () => setShowAnnotations((v) => !v) }}
                study={{ available: !!sermon.sourceFacultySessionId, on: showStudyPanel, toggle: () => setShowStudyPanel((v) => !v) }}
                onExit={salir}
            />

            <div className="h-[calc(100vh-var(--alto-barra))] w-full flex-1 overflow-hidden">
                {showAnnotations || showStudyPanel ? (
                    <ResizablePanelGroup direction="horizontal" className="h-full w-full rounded-lg border">
                        <ResizablePanel defaultSize={showAnnotations && showStudyPanel ? 50 : 60} minSize={30}>
                            <div ref={scrollRef} onScroll={onScroll} className="h-full w-full overflow-y-auto p-4 pt-24 focus:outline-none sm:p-6 sm:pt-24" onClick={() => setShowControls((v) => !v)} data-testid="preach-scroll">
                                {manuscrito}
                            </div>
                        </ResizablePanel>
                        {showAnnotations && (
                            <>
                                <ResizableHandle withHandle className="bg-border transition-colors hover:bg-primary/20" />
                                <ResizablePanel defaultSize={showStudyPanel ? 25 : 40} minSize={20}>
                                    <div className="relative h-full bg-background">
                                        <SermonAnnotator sermonId={id!} scrollContainerRef={scrollRef} />
                                    </div>
                                </ResizablePanel>
                            </>
                        )}
                        {showStudyPanel && sermon.sourceFacultySessionId && (
                            <>
                                <ResizableHandle withHandle className="bg-border transition-colors hover:bg-primary/20" />
                                <ResizablePanel defaultSize={showAnnotations ? 25 : 40} minSize={20}>
                                    <div className="h-full overflow-hidden">
                                        <StudySessionPanel sessionId={sermon.sourceFacultySessionId} onClose={() => setShowStudyPanel(false)} />
                                    </div>
                                </ResizablePanel>
                            </>
                        )}
                    </ResizablePanelGroup>
                ) : (
                    <div ref={scrollRef} onScroll={onScroll} className="mx-auto h-full w-full max-w-4xl overflow-y-auto p-8 pb-32 pt-24 focus:outline-none" onClick={() => setShowControls((v) => !v)} data-testid="preach-scroll">
                        {manuscrito}
                    </div>
                )}
            </div>

            <HighlightToolbar selectedText={selection} onHighlight={(color, style) => void addMark(color, style)} onClose={() => window.getSelection()?.removeAllRanges()} />

            {timer.running && !showControls && <FloatingTimer timeLeft={timer.timeLeft} onShowControls={() => setShowControls(true)} />}

            <Dialog open={showTimerSettings} onOpenChange={setShowTimerSettings}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{t('preachMode.timer.settings')}</DialogTitle>
                    </DialogHeader>
                    <form
                        className="space-y-4 py-4"
                        onSubmit={(e) => {
                            e.preventDefault();
                            const m = Math.max(1, Math.round(Number(minutosEditados) || 30));
                            timer.setTargetMinutes(m);
                            if (id) void sermonMarksService.savePreachSettings(id, { targetMinutes: m }).catch(() => undefined);
                            setShowTimerSettings(false);
                        }}
                    >
                        <div className="space-y-2">
                            <Label htmlFor="preach-minutes">{t('preachMode.timer.duration')}</Label>
                            <Input id="preach-minutes" type="number" min={1} value={minutosEditados} onChange={(e) => setMinutosEditados(e.target.value)} data-testid="preach-minutes" />
                            <p className="text-xs text-muted-foreground">{t('preachMode.timer.savedForSermon')}</p>
                        </div>
                        <Button type="submit" className="w-full">{t('preachMode.timer.saveAndReset')}</Button>
                    </form>
                </DialogContent>
            </Dialog>

            <BibleVerseDialog reference={reference} onClose={() => setReference(null)} textClassName="text-lg leading-relaxed" />

            <PreachingLogDialog
                open={ofrecerRegistro}
                onOpenChange={(o) => {
                    setOfrecerRegistro(o);
                    if (!o) navigate(`/dashboard/sermons/${id}`);
                }}
                title={t('preachMode.logAfter.title')}
                description={t('preachMode.logAfter.description')}
                initial={{ date: new Date(), durationMinutes: Math.max(1, Math.round(timer.elapsedSeconds / 60)) }}
                submitLabel={t('preachMode.logAfter.submit')}
                secondary={{ label: t('preachMode.logAfter.skip'), onClick: () => navigate(`/dashboard/sermons/${id}`) }}
                onSubmit={async (log) => {
                    try {
                        await sermonService.logPreaching(sermon.id, log);
                        void invalidarLista();
                        toast.success(t('toast.logSuccess'));
                        return true;
                    } catch {
                        toast.error(t('toast.logError'));
                        return false;
                    }
                }}
            />

            {isBlackout && (
                <button type="button" className="fixed inset-0 z-[100] flex items-center justify-center bg-black" onClick={() => setIsBlackout(false)} aria-label={t('preachMode.blackout')}>
                    <span className="text-sm text-white/60">{t('preachMode.blackout')}</span>
                </button>
            )}

            {scrollProgress > 0 && (
                <div className="fixed left-0 right-0 top-0 z-[60] h-1.5 bg-muted/40" aria-hidden>
                    <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${scrollProgress}%` }} />
                </div>
            )}

            {isFullscreen && (
                <div className="fixed bottom-4 left-4 z-50 rounded-lg border bg-background/90 px-4 py-3 text-xs text-muted-foreground backdrop-blur">
                    <div className="space-y-1">
                        <div><kbd className="rounded bg-muted px-1.5 py-0.5 text-foreground">B</kbd> = {t('preachMode.shortcuts.blackout')}</div>
                        <div><kbd className="rounded bg-muted px-1.5 py-0.5 text-foreground">ESC</kbd> = {t('preachMode.shortcuts.exit')}</div>
                    </div>
                </div>
            )}
        </div>
    );
}
