import React from 'react';
import { Link } from 'react-router-dom';
import { Sprout, Trash2 } from 'lucide-react';
import type { SermonEntity } from '@dosfilos/domain';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { PastoralSeedSummary } from '@/hooks/usePastoralSeedsByUser';
import type { BulkSelectionApi } from '../../hooks/useBulkSelection';
import { useTranslation } from '@/i18n';
import { formatEditedAgo } from '@/lib/sermonDates';
import type { SermonsViewMode } from '../../hooks/useSermonsListView';
import { SermonInProgressCard } from './SermonInProgressCard';
import { SermonsNoResults } from './SermonsListStates';
import { TOUCH_ICON } from './SermonRowActions';

interface Props {
    studies: readonly SermonEntity[];
    seedOf: (id: string) => PastoralSeedSummary | undefined;
    viewMode: SermonsViewMode;
    selection: BulkSelectionApi;
    onDelete: (id: string) => void;
    filtering: boolean;
    onClearFilters: () => void;
    now: Date;
}

/**
 * «Estudios en curso»: los estudios guiados a medio hacer (fase 3.7, sacado
 * de la página). La pestaña «Estudios terminados» ya no existe (D3): un
 * estudio que rindió sermón está en la lista de sermones, con su estudio.
 */
export const StudiesInProgressList: React.FC<Props> = ({ studies, seedOf, viewMode, selection, onDelete, filtering, onClearFilters, now }) => {
    const { t, i18n } = useTranslation('sermons');

    if (studies.length === 0) {
        return <SermonsNoResults message={filtering ? t('noResults') : t('list.studiesEmpty')} {...(filtering ? { onClear: onClearFilters } : {})} />;
    }

    if (viewMode === 'grid') {
        return (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {studies.map((s) => {
                    const seed = seedOf(s.id)!;
                    return (
                        <SermonInProgressCard
                            key={s.id}
                            sermonId={s.id}
                            title={s.title}
                            passage={s.bibleReferences?.[0] ?? seed.passage}
                            seed={seed}
                            onDelete={() => onDelete(s.id)}
                            selected={selection.isSelected(s.id)}
                            onToggleSelect={selection.toggle}
                            selectionActive={selection.count > 0}
                        />
                    );
                })}
            </div>
        );
    }

    return (
        <div className="overflow-x-auto rounded-xl border bg-card">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead className="w-12"><span className="sr-only">{t('list.selectColumn')}</span></TableHead>
                        <TableHead className="min-w-[220px]">{t('table.title')}</TableHead>
                        <TableHead>{t('list.studyPassage')}</TableHead>
                        <TableHead>{t('list.studyProgress')}</TableHead>
                        <TableHead>{t('list.studyUpdated')}</TableHead>
                        <TableHead className="text-right"><span className="sr-only">{t('table.actions')}</span></TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {studies.map((s) => {
                        const seed = seedOf(s.id)!;
                        const pct = Math.round((seed.completedSteps / Math.max(seed.totalSteps, 1)) * 100);
                        const marcado = selection.isSelected(s.id);
                        return (
                            <TableRow key={s.id} data-state={marcado ? 'selected' : undefined}>
                                <TableCell>
                                    <div className="flex h-9 w-9 items-center justify-center [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11">
                                        <Checkbox
                                            checked={marcado}
                                            onCheckedChange={() => selection.toggle(s.id)}
                                            aria-label={marcado ? t('list.unselect', { title: s.title }) : t('list.select', { title: s.title })}
                                        />
                                    </div>
                                </TableCell>
                                <TableCell className="max-w-0">
                                    <div className="flex items-center gap-2">
                                        <Sprout className="h-4 w-4 shrink-0 text-success" aria-hidden />
                                        <span className="truncate font-medium" title={s.title}>{s.title}</span>
                                    </div>
                                </TableCell>
                                <TableCell className="font-bible text-[15px]">{s.bibleReferences?.[0] ?? seed.passage}</TableCell>
                                <TableCell>
                                    <div className="flex items-center gap-2">
                                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t('list.studyProgress')}>
                                            <div className={`h-full ${seed.completed ? 'bg-success' : 'bg-warning'}`} style={{ width: `${pct}%` }} />
                                        </div>
                                        <span className="text-xs tabular-nums text-muted-foreground">{seed.completedSteps}/{seed.totalSteps}</span>
                                    </div>
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                    {formatEditedAgo(seed.updatedAt, i18n.language, now)}
                                </TableCell>
                                <TableCell className="text-right">
                                    <div className="flex items-center justify-end gap-1">
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => onDelete(s.id)}
                                            className={`${TOUCH_ICON} text-muted-foreground hover:text-destructive`}
                                            aria-label={t('list.studyDelete', { title: s.title })}
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                        <Button asChild size="sm">
                                            <Link to={`/dashboard/sermons/generate?id=${s.id}`}>{t('list.studyContinue')}</Link>
                                        </Button>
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
