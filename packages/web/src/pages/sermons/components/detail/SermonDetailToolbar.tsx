import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Minus, PenLine, PenTool, Plus, Presentation, Send, Type } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SermonEntity } from '@dosfilos/domain';
import { Button } from '@/components/ui/button';
import { SermonActionsMenu, type SermonMenuHandlers } from '@/components/sermons/SermonActionsMenu';
import { SermonStatusChip } from '@/components/sermons/SermonStatusChip';
import { cn } from '@/lib/utils';
import { SERMON_FONT_MAX, SERMON_FONT_MIN } from '../../hooks/useSermonFontSize';

/** 36 px con mouse; 44 px en pantallas táctiles. */
const TACTIL = '[@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:min-w-[2.75rem]';

interface Props {
    sermon: SermonEntity;
    /** El título aparece en la barra cuando el del sermón ya quedó arriba. */
    scrolled: boolean;
    wide: boolean;
    /** `locked`: con las notas abiertas la letra no cambia (la tinta se dibujó a ese tamaño). */
    font: { size: number; smaller: () => void; larger: () => void; locked?: boolean };
    notes: { open: boolean; toggle: () => void };
    busy: boolean;
    onEdit: () => void;
    onPublish: () => void;
    onPreach: () => void;
    menu: SermonMenuHandlers;
}

/**
 * La barra del detalle (fase 4.3). Antes: nueve controles, casi todos ícono
 * sin nombre, y «Publicar» escondido bajo «Compartir». Ahora a la vista solo
 * lo que se hace con el sermón abierto —leer (letra, notas), editar,
 * publicar si es borrador, predicar— y todo lo demás en el menú único. Todos
 * los botones tienen nombre. El estado se dice aquí, una sola vez.
 */
export const SermonDetailToolbar: React.FC<Props> = ({ sermon, scrolled, wide, font, notes, busy, onEdit, onPublish, onPreach, menu }) => {
    const { t } = useTranslation('sermonDetail');
    const borrador = sermon.status === 'draft' || sermon.status === 'working';

    return (
        <div className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/70" data-testid="sermon-detail-toolbar">
            <div className={cn('flex h-14 items-center justify-between gap-2 px-3 sm:px-6 lg:px-8', wide ? 'w-full' : 'mx-auto max-w-5xl')}>
                <div className="flex min-w-0 items-center gap-2">
                    <Button asChild variant="ghost" size="icon" className={cn('h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground', TACTIL)}>
                        <Link to="/dashboard/sermons" aria-label={t('toolbar.back')} title={t('toolbar.back')}>
                            <ArrowLeft className="h-5 w-5" aria-hidden />
                        </Link>
                    </Button>
                    <SermonStatusChip status={sermon.status} className="shrink-0" />
                    <span
                        className={cn(
                            'hidden min-w-0 truncate font-serif text-[15px] font-bold transition-opacity duration-200 md:block md:max-w-[18rem] xl:max-w-md',
                            scrolled ? 'opacity-100' : 'pointer-events-none opacity-0',
                        )}
                        aria-hidden={!scrolled}
                        data-testid="sermon-toolbar-title"
                    >
                        {sermon.title}
                    </span>
                </div>

                <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
                    <div role="group" aria-label={t('toolbar.fontGroup')} className="flex items-center rounded-full border bg-muted/50 px-0.5 sm:mr-1 sm:px-1">
                        <Type className="ml-1.5 hidden h-3.5 w-3.5 text-muted-foreground sm:block" aria-hidden />
                        <Button variant="ghost" size="icon" className={cn('h-8 w-8 rounded-full', TACTIL)} onClick={font.smaller} disabled={font.locked || font.size <= SERMON_FONT_MIN} aria-label={t('toolbar.fontSmaller')} title={t('toolbar.fontSmaller')}>
                            <Minus className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                        <span className="w-7 text-center text-xs tabular-nums" aria-live="polite">
                            <span className="sr-only">{t('toolbar.fontGroup')}: </span>
                            {font.size}
                        </span>
                        <Button variant="ghost" size="icon" className={cn('h-8 w-8 rounded-full', TACTIL)} onClick={font.larger} disabled={font.locked || font.size >= SERMON_FONT_MAX} aria-label={t('toolbar.fontLarger')} title={t('toolbar.fontLarger')}>
                            <Plus className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                    </div>

                    <Button
                        variant={notes.open ? 'secondary' : 'ghost'}
                        size="sm"
                        className={cn('h-9 gap-2', TACTIL)}
                        onClick={notes.toggle}
                        aria-pressed={notes.open}
                        aria-label={t('toolbar.notes')}
                    >
                        <PenTool className="h-4 w-4" aria-hidden />
                        <span className="hidden xl:inline">{t('toolbar.notes')}</span>
                    </Button>

                    <Button variant="ghost" size="sm" className={cn('h-9 gap-2', TACTIL)} onClick={onEdit} aria-label={t('toolbar.edit')} data-testid="sermon-toolbar-edit">
                        <PenLine className="h-4 w-4" aria-hidden />
                        <span className="hidden lg:inline">{t('toolbar.edit')}</span>
                    </Button>

                    {borrador && (
                        <Button variant="outline" size="sm" className={cn('h-9 gap-2', TACTIL)} onClick={onPublish} disabled={busy} aria-label={t('toolbar.publish')} data-testid="sermon-toolbar-publish">
                            <Send className="h-4 w-4" aria-hidden />
                            <span className="hidden sm:inline">{t('toolbar.publish')}</span>
                        </Button>
                    )}

                    <Button size="sm" className={cn('h-9 gap-2', TACTIL)} onClick={onPreach} aria-label={t('toolbar.preach')} data-testid="sermon-toolbar-preach">
                        <Presentation className="h-4 w-4" aria-hidden />
                        <span className="hidden sm:inline">{t('toolbar.preach')}</span>
                    </Button>

                    <SermonActionsMenu sermon={sermon} busy={busy} handlers={menu} triggerClassName={cn('h-9 w-9', TACTIL)} />
                </div>
            </div>
        </div>
    );
};
