import React from 'react';
import { Link } from 'react-router-dom';
import { sermonGaps, type AIProject } from '@dosfilos/domain';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SermonStatusChip } from '@/components/sermons/SermonStatusChip';
import { SermonGapsNote } from '@/components/sermons/SermonGapsNote';
import { SermonVersionsPopover } from '@/components/sermons/SermonVersionsPopover';
import { useTranslation } from '@/i18n';
import { formatEditedAgo, formatSermonDay, formatSermonDayLong } from '@/lib/sermonDates';
import { cn } from '@/lib/utils';
import type { SermonVersionGroup } from '../../utils/groupSermonVersions';
import { sermonRefs } from '../../utils/sermonRefs';
import { SermonRowActions } from './SermonRowActions';
import type { SermonItemHandlers } from './SermonCard';

interface SermonsTableProps {
    groups: readonly SermonVersionGroup[];
    getSeriesName: (seriesId?: string) => string | null;
    projectById: ReadonlyMap<string, AIProject>;
    now: Date;
    handlers: SermonItemHandlers;
    selection: {
        isSelected: (id: string) => boolean;
        active: boolean;
        onToggle: (id: string) => void;
    };
}

/**
 * La vista de lista (fase 3.2 y 3.6): el mismo orden de lectura que la
 * tarjeta —pasaje, título, serie y cuándo— y la misma selección múltiple, con
 * la casilla siempre a la vista (antes solo las tarjetas tenían selección, y
 * solo al pasar el mouse: en la tablet no existía).
 */
export const SermonsTable: React.FC<SermonsTableProps> = ({ groups, getSeriesName, projectById, now, handlers, selection }) => {
    const { t, i18n } = useTranslation('sermons');

    return (
        <div className="overflow-x-auto rounded-xl border bg-card">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead className="w-12"><span className="sr-only">{t('list.selectColumn')}</span></TableHead>
                        <TableHead className="min-w-[260px]">{t('list.tablePassage')}</TableHead>
                        <TableHead className="hidden lg:table-cell">{t('table.plan')}</TableHead>
                        <TableHead className="whitespace-nowrap">{t('list.tableDate')}</TableHead>
                        <TableHead>{t('table.status')}</TableHead>
                        <TableHead className="text-right"><span className="sr-only">{t('table.actions')}</span></TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {groups.map(({ root: s, versions }) => {
                        const refs = sermonRefs(s.bibleReferences);
                        const serie = getSeriesName(s.seriesId);
                        const project = s.projectId ? projectById.get(s.projectId) ?? null : null;
                        const marcado = selection.isSelected(s.id);
                        const dia = formatSermonDay(s.scheduledDate, i18n.language, now);
                        const predicado = s.lastPreachedAt ? formatSermonDay(s.lastPreachedAt, i18n.language, now) : null;
                        return (
                            <TableRow key={s.id} data-state={marcado ? 'selected' : undefined} data-testid={`sermon-row-${s.id}`}>
                                <TableCell className="align-top">
                                    <div className="flex h-9 w-9 items-center justify-center [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11">
                                        <Checkbox
                                            checked={marcado}
                                            onCheckedChange={() => selection.onToggle(s.id)}
                                            aria-label={marcado ? t('list.unselect', { title: s.title }) : t('list.select', { title: s.title })}
                                            data-testid={`sermon-row-checkbox-${s.id}`}
                                        />
                                    </div>
                                </TableCell>
                                <TableCell className="max-w-0 align-top">
                                    {refs.preview && (
                                        <p className="truncate font-bible text-[15px] font-semibold text-primary-text" title={refs.full}>{refs.preview}</p>
                                    )}
                                    <div className="flex min-w-0 items-center gap-2">
                                        <Link
                                            to={`/dashboard/sermons/${s.id}`}
                                            onClick={(e) => {
                                                if (selection.active) {
                                                    e.preventDefault();
                                                    selection.onToggle(s.id);
                                                }
                                            }}
                                            className="min-w-0 truncate font-serif text-[15px] font-bold text-foreground hover:text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                                            title={s.title}
                                        >
                                            {s.title}
                                        </Link>
                                        <SermonVersionsPopover root={s} versions={versions} className="shrink-0" />
                                    </div>
                                    <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                                        {serie && <span className="truncate lg:hidden">{serie} ·</span>}
                                        <span className="shrink-0">
                                            {predicado ? t('list.preachedOn', { date: predicado }) : t('list.editedAgo', { when: formatEditedAgo(s.updatedAt, i18n.language, now) })}
                                        </span>
                                        {project && (
                                            <Link
                                                to={`/dashboard/projects/${project.id}`}
                                                className="inline-flex min-w-0 items-center gap-1 truncate hover:text-foreground"
                                                title={t('actions.viewProject', { title: project.title })}
                                            >
                                                <span aria-hidden>·</span>
                                                <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', `bg-${project.color}-500`)} aria-hidden />
                                                <span className="truncate">{project.title}</span>
                                            </Link>
                                        )}
                                    </p>
                                    <SermonGapsNote gaps={sermonGaps(s, now)} className="mt-1" />
                                </TableCell>
                                <TableCell className="hidden max-w-[200px] align-top lg:table-cell">
                                    {serie && s.seriesId ? (
                                        <Link to={`/dashboard/plans/${s.seriesId}`} className="block truncate text-sm text-primary-text hover:underline" title={serie}>
                                            {serie}
                                        </Link>
                                    ) : (
                                        <span className="text-sm text-muted-foreground"><span aria-hidden>—</span><span className="sr-only">{t('filters.noPlan')}</span></span>
                                    )}
                                </TableCell>
                                <TableCell className="whitespace-nowrap align-top text-sm">
                                    {dia ? (
                                        <span title={formatSermonDayLong(s.scheduledDate, i18n.language) ?? undefined}>{dia}</span>
                                    ) : (
                                        <span className="text-muted-foreground"><span aria-hidden>—</span><span className="sr-only">{t('schedule.none')}</span></span>
                                    )}
                                </TableCell>
                                <TableCell className="align-top">
                                    <SermonStatusChip status={s.status} />
                                </TableCell>
                                <TableCell className="align-top text-right">
                                    <div className="flex justify-end">
                                        <SermonRowActions
                                            sermon={s}
                                            onDelete={() => handlers.onDelete(s.id)}
                                            {...(handlers.onLink ? { onLink: () => handlers.onLink!(s.id) } : {})}
                                            {...(handlers.onLinkPlan ? { onLinkPlan: () => handlers.onLinkPlan!(s.id) } : {})}
                                            {...(handlers.onCreateVersion ? { onCreateVersion: () => handlers.onCreateVersion!(s.id) } : {})}
                                        />
                                    </div>
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
        </div>
    );
};
