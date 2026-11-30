import React, { useState } from 'react';
import { ArrowLeft, Clock, Eraser, GraduationCap, ListOrdered, Maximize, Minimize, Minus, Pause, Pen, Play, Plus, RotateCcw, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { formatPreachTime } from './usePreachTimer';

interface Props {
    title: string;
    visible: boolean;
    sections: readonly { title: string; slug: string }[];
    onJump: (slug: string) => void;
    timer: { timeLeft: number; running: boolean; toggle: () => void; reset: () => void; openSettings: () => void };
    fontSize: number;
    onFont: (delta: number) => void;
    fullscreen: { on: boolean; toggle: () => void };
    marksCount: number;
    onClearMarks: () => void;
    notes: { on: boolean; toggle: () => void };
    study: { available: boolean; on: boolean; toggle: () => void };
    onExit: () => void;
}

const TACTIL = '[@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11';

/**
 * La barra del púlpito (fase 5.1, sacada de la página). Todos los botones con
 * nombre (antes, casi todos solo ícono). Borrar todos los resaltados pide
 * confirmación: ya no son del navegador, son de la cuenta y de la tablet.
 */
export const PreachToolbar: React.FC<Props> = (p) => {
    const { t } = useTranslation('sermonDetail');
    const [confirmar, setConfirmar] = useState(false);
    const urgencia = p.timer.timeLeft <= 0 ? 'text-destructive animate-pulse' : p.timer.timeLeft <= 5 * 60 ? 'text-destructive' : p.timer.timeLeft <= 10 * 60 ? 'text-warning-subtle-foreground' : 'text-muted-foreground';

    return (
        <div
            className={cn('fixed left-0 right-0 top-0 z-50 flex items-center justify-between gap-4 border-b bg-background/95 p-3 backdrop-blur transition-transform duration-300 sm:p-4', !p.visible && '-translate-y-full')}
            data-testid="preach-toolbar"
            onClick={(e) => e.stopPropagation()}
        >
            <div className="flex min-w-0 items-center gap-3">
                <Button variant="ghost" size="sm" onClick={p.onExit} data-testid="preach-exit">
                    <ArrowLeft className="mr-2 h-4 w-4" aria-hidden />
                    {t('preachMode.exit')}
                </Button>
                <div className="hidden h-6 w-px bg-border lg:block" />
                <h1 className="hidden max-w-[300px] truncate font-semibold lg:block lg:max-w-[600px]">{p.title}</h1>
            </div>

            <div className="flex items-center gap-2 md:gap-3">
                {p.sections.length > 0 && (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="outline" size="sm" aria-label={t('preachMode.sections')}>
                                <ListOrdered className="h-4 w-4" aria-hidden />
                                <span className="ml-2 hidden md:inline">{t('preachMode.sections')}</span>
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="max-h-[60vh] w-64 overflow-y-auto">
                            <DropdownMenuLabel>{t('preachMode.sectionsLabel')}</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            {p.sections.map((s) => (
                                <DropdownMenuItem key={s.slug} onClick={() => p.onJump(s.slug)} className="cursor-pointer">
                                    {s.title}
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}

                <div role="group" aria-label={t('preachMode.timer.label')} className="flex items-center gap-2 rounded-full bg-muted/50 px-3 py-1.5">
                    <Clock className={cn('h-4 w-4', urgencia)} aria-hidden />
                    {/* D5 — escala con el cuerpo: desde el atril, a 14 px no se lee. */}
                    <span className={cn('text-center font-mono font-semibold tabular-nums', urgencia)} style={{ fontSize: `${Math.round(p.fontSize * 1.4)}px`, minWidth: '3.4em' }} data-testid="preach-timer" aria-live="off">
                        {formatPreachTime(p.timer.timeLeft)}
                    </span>
                    <div className="flex items-center gap-0.5">
                        <Button variant="ghost" size="icon" className={cn('h-8 w-8', TACTIL)} onClick={p.timer.toggle} aria-label={p.timer.running ? t('preachMode.timer.pause') : t('preachMode.timer.start')} data-testid="preach-timer-toggle">
                            {p.timer.running ? <Pause className="h-3.5 w-3.5" aria-hidden /> : <Play className="h-3.5 w-3.5" aria-hidden />}
                        </Button>
                        <Button variant="ghost" size="icon" className={cn('h-8 w-8', TACTIL)} onClick={p.timer.reset} aria-label={t('preachMode.timer.reset')}>
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                        <Button variant="ghost" size="icon" className={cn('h-8 w-8', TACTIL)} onClick={p.timer.openSettings} aria-label={t('preachMode.timer.settings')}>
                            <Settings className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                    </div>
                </div>

                <Button variant={p.fullscreen.on ? 'default' : 'outline'} size="icon" className={TACTIL} onClick={p.fullscreen.toggle} aria-label={p.fullscreen.on ? t('preachMode.exitFullScreen') : t('preachMode.fullScreen')}>
                    {p.fullscreen.on ? <Minimize className="h-4 w-4" aria-hidden /> : <Maximize className="h-4 w-4" aria-hidden />}
                </Button>

                <div role="group" aria-label={t('toolbar.fontGroup')} className="flex items-center gap-1">
                    <Button variant="outline" size="icon" className={TACTIL} onClick={() => p.onFont(-2)} aria-label={t('toolbar.fontSmaller')}>
                        <Minus className="h-4 w-4" aria-hidden />
                    </Button>
                    <span className="w-10 text-center text-sm tabular-nums" data-testid="preach-font-size">{p.fontSize}px</span>
                    <Button variant="outline" size="icon" className={TACTIL} onClick={() => p.onFont(2)} aria-label={t('toolbar.fontLarger')}>
                        <Plus className="h-4 w-4" aria-hidden />
                    </Button>
                </div>

                {p.marksCount > 0 && (
                    <div className="flex items-center gap-2">
                        <span className="hidden items-center gap-1.5 rounded-full bg-muted/50 px-3 py-1.5 text-xs text-muted-foreground md:flex">
                            <span className="h-2 w-2 rounded-full bg-warning" aria-hidden />
                            {t('preachMode.highlights', { count: p.marksCount })}
                        </span>
                        {confirmar ? (
                            <div role="alert" className="flex items-center gap-1 rounded-md border border-destructive/40 bg-destructive/5 px-2 py-1">
                                <span className="text-xs">{t('marks.confirmClear', { count: p.marksCount })}</span>
                                <Button size="sm" variant="ghost" onClick={() => setConfirmar(false)}>{t('dialogs.delete.cancel')}</Button>
                                <Button size="sm" variant="destructive" onClick={() => { setConfirmar(false); p.onClearMarks(); }} data-testid="preach-clear-confirm">
                                    {t('dialogs.delete.confirm')}
                                </Button>
                            </div>
                        ) : (
                            <Button variant="outline" size="icon" className={TACTIL} onClick={() => setConfirmar(true)} aria-label={t('preachMode.clearHighlights')} data-testid="preach-clear-marks">
                                <Eraser className="h-4 w-4" aria-hidden />
                            </Button>
                        )}
                    </div>
                )}

                <Button variant={p.notes.on ? 'default' : 'outline'} size="icon" className={TACTIL} onClick={p.notes.toggle} aria-pressed={p.notes.on} aria-label={t('preachMode.annotations')}>
                    <Pen className="h-4 w-4" aria-hidden />
                </Button>

                {p.study.available && (
                    <Button variant={p.study.on ? 'default' : 'outline'} size="icon" className={TACTIL} onClick={p.study.toggle} aria-pressed={p.study.on} aria-label={p.study.on ? t('preachMode.studyPanel.hide') : t('preachMode.studyPanel.show')}>
                        <GraduationCap className="h-4 w-4" aria-hidden />
                    </Button>
                )}
            </div>
        </div>
    );
};
