import React from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { etiquetasVisibles, sermonGaps, type AIProject, type SermonEntity } from '@dosfilos/domain';
import { Checkbox } from '@/components/ui/checkbox';
import { SermonStatusChip } from '@/components/sermons/SermonStatusChip';
import { SermonGapsNote } from '@/components/sermons/SermonGapsNote';
import { SermonVersionsPopover } from '@/components/sermons/SermonVersionsPopover';
import { useTranslation } from '@/i18n';
import { formatEditedAgo, formatSermonDay, formatSermonDayLong } from '@/lib/sermonDates';
import { cn } from '@/lib/utils';
import { sermonRefs } from '../../utils/sermonRefs';
import { SermonRowActions } from './SermonRowActions';

export interface SermonItemHandlers {
    onDelete: (id: string) => void;
    onLink?: (id: string) => void;
    onLinkPlan?: (id: string) => void;
    onCreateVersion?: (id: string) => void;
}

export interface SermonSelection {
    selected: boolean;
    /** Hay alguno marcado en la página: tocar la tarjeta marca en vez de abrir. */
    active: boolean;
    onToggle: (id: string) => void;
}

interface SermonCardProps {
    sermon: SermonEntity;
    versions: readonly SermonEntity[];
    seriesName: string | null;
    project: AIProject | null;
    now: Date;
    handlers: SermonItemHandlers;
    selection?: SermonSelection;
    /** Tarjeta del bloque «Esta semana»: la fecha va resaltada. */
    thisWeek?: boolean;
}

/**
 * La tarjeta de un sermón (fase 3.2). Se lee en el orden en que el pastor
 * busca: el PASAJE arriba (en la tipografía bíblica de la marca), el título,
 * la serie y cuándo se predicó o editó, el estado a la derecha. Antes lo
 * primero era la fecha de edición sin rótulo y el pasaje iba último, en gris.
 *
 * Toda la tarjeta es un enlace real (el título, con su área estirada): se
 * abre con teclado y con el lector de pantalla oye el título. Los controles
 * de adentro (selección, versiones, serie, acciones) quedan por encima.
 * Sin carrusel: las versiones van en su chip.
 */
export const SermonCard: React.FC<SermonCardProps> = ({ sermon, versions, seriesName, project, now, handlers, selection, thisWeek = false }) => {
    const { t, i18n } = useTranslation('sermons');
    const refs = sermonRefs(sermon.bibleReferences);
    const dia = formatSermonDay(sermon.scheduledDate, i18n.language, now);
    const diaLargo = formatSermonDayLong(sermon.scheduledDate, i18n.language);
    const predicado = sermon.lastPreachedAt ? formatSermonDay(sermon.lastPreachedAt, i18n.language, now) : null;
    const cuando = predicado ? t('list.preachedOn', { date: predicado }) : t('list.editedAgo', { when: formatEditedAgo(sermon.updatedAt, i18n.language, now) });
    const gaps = sermonGaps(sermon, now);
    const marcando = !!selection?.active;

    return (
        <article
            data-testid={`sermon-card-${sermon.id}`}
            className={cn(
                'group relative flex flex-col rounded-xl border bg-card p-4 text-card-foreground shadow-sm transition-[border-color,box-shadow] sm:p-5',
                'hover:border-primary/40 hover:shadow-md',
                selection?.selected && 'border-primary ring-2 ring-primary/30',
            )}
        >
            {/* La casilla va en la esquina, encima del borde: no le quita ancho
                al pasaje ni al título (antes reservaba un hueco en cada tarjeta).
                Se ve al pasar el mouse, con foco, marcando, y siempre en táctil. */}
            {selection && (
                <div
                    className={cn(
                        'absolute -left-3 -top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full border bg-card shadow-sm [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11',
                        'transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100',
                        marcando || selection.selected ? 'opacity-100' : 'opacity-0',
                    )}
                >
                    <Checkbox
                        checked={selection.selected}
                        onCheckedChange={() => selection.onToggle(sermon.id)}
                        aria-label={selection.selected ? t('list.unselect', { title: sermon.title }) : t('list.select', { title: sermon.title })}
                        data-testid={`sermon-card-checkbox-${sermon.id}`}
                    />
                </div>
            )}
            {/* En táctil la casilla está siempre: la primera fila le deja lugar. */}
            <div className={cn('flex items-start gap-3', selection && '[@media(hover:none)]:pl-5')}>
                <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 truncate font-bible text-[15px] font-semibold leading-6 text-primary-text" title={refs.full || undefined}>
                            {refs.preview}
                        </p>
                        <SermonStatusChip status={sermon.status} className="shrink-0" />
                    </div>
                    <h3 className="mt-1 line-clamp-2 font-serif text-[17px] font-bold leading-snug text-foreground">
                        <Link
                            to={`/dashboard/sermons/${sermon.id}`}
                            onClick={(e) => {
                                if (marcando && selection) {
                                    e.preventDefault();
                                    selection.onToggle(sermon.id);
                                }
                            }}
                            className={cn(
                                'outline-none after:absolute after:inset-0 after:rounded-xl after:content-[""]',
                                'focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-offset-2 focus-visible:after:ring-offset-background',
                            )}
                            data-testid={`sermon-card-link-${sermon.id}`}
                        >
                            {sermon.title}
                        </Link>
                    </h3>
                    <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                        {seriesName && sermon.seriesId && (
                            <>
                                <Link
                                    to={`/dashboard/plans/${sermon.seriesId}`}
                                    className="relative z-10 min-w-0 truncate font-medium text-primary-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                                    title={seriesName}
                                >
                                    {seriesName}
                                </Link>
                                <span aria-hidden>·</span>
                            </>
                        )}
                        {!seriesName && sermon.category && (
                            <>
                                <span className="min-w-0 truncate">{sermon.category}</span>
                                <span aria-hidden>·</span>
                            </>
                        )}
                        <span className="shrink-0">{cuando}</span>
                    </p>
                </div>
            </div>

            {(dia || versions.length > 0 || project) && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                    {dia && (
                        <span
                            className={cn(
                                // Por encima del enlace estirado: si no, su `title` no aparece.
                                'relative z-10 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
                                thisWeek ? 'border-primary/40 bg-primary/10 text-primary-text' : 'border-border text-foreground',
                            )}
                            title={diaLargo ? t('list.scheduledFor', { date: diaLargo }) : undefined}
                            data-testid="sermon-card-date"
                        >
                            <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                            <span className="sr-only">{t('schedule.label')}: </span>
                            {dia}
                        </span>
                    )}
                    <SermonVersionsPopover root={sermon} versions={versions} />
                    {project && (
                        <Link
                            to={`/dashboard/projects/${project.id}`}
                            className="relative z-10 inline-flex max-w-full items-center gap-1.5 truncate rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            title={t('actions.viewProject', { title: project.title })}
                        >
                            <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', `bg-${project.color}-500`)} aria-hidden />
                            <span className="truncate">{project.title}</span>
                        </Link>
                    )}
                </div>
            )}

            <SermonGapsNote gaps={gaps} className="mt-2.5" />

            <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                <p className="relative z-10 min-w-0 truncate text-xs text-muted-foreground" title={etiquetasVisibles(sermon.tags).join(', ') || undefined}>
                    {etiquetasVisibles(sermon.tags).slice(0, 3).join(' · ')}
                </p>
                <SermonRowActions
                    sermon={sermon}
                    onDelete={() => handlers.onDelete(sermon.id)}
                    {...(handlers.onLink ? { onLink: () => handlers.onLink!(sermon.id) } : {})}
                    {...(handlers.onLinkPlan ? { onLinkPlan: () => handlers.onLinkPlan!(sermon.id) } : {})}
                    {...(handlers.onCreateVersion ? { onCreateVersion: () => handlers.onCreateVersion!(sermon.id) } : {})}
                />
            </div>
        </article>
    );
};
