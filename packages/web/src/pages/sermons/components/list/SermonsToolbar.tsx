import React from 'react';
import { LayoutGrid, List, Search, X } from 'lucide-react';
import type { SermonSeriesEntity } from '@dosfilos/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useTranslation } from '@/i18n';
import { cn } from '@/lib/utils';
import type { SermonsListView, SermonsTab } from '../../hooks/useSermonsListView';
import { SermonsFilterPanel } from './SermonsFilterPanel';

interface SermonsToolbarProps {
    view: SermonsListView;
    tab: SermonsTab;
    series: readonly SermonSeriesEntity[];
    getSeriesName: (id?: string) => string | null;
}

/** Un control segmentado accesible: botones con `aria-pressed` y nombre. */
function Segmentos<T extends string>({ label, value, onChange, items }: {
    label: string;
    value: T;
    onChange: (v: T) => void;
    items: readonly { value: T; label: string; icon?: React.ReactNode }[];
}) {
    return (
        <div role="group" aria-label={label} className="inline-flex rounded-lg bg-muted p-[3px]">
            {items.map((it) => (
                <button
                    key={it.value}
                    type="button"
                    aria-pressed={value === it.value}
                    aria-label={it.icon ? it.label : undefined}
                    title={it.icon ? it.label : undefined}
                    onClick={() => onChange(it.value)}
                    className={cn(
                        'inline-flex h-8 min-w-[2rem] items-center justify-center gap-1.5 rounded-md px-2.5 text-[13px] transition-colors [@media(pointer:coarse)]:h-10',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        value === it.value ? 'bg-card font-semibold text-foreground shadow-sm' : 'font-medium text-muted-foreground hover:text-foreground',
                    )}
                >
                    {it.icon ?? it.label}
                </button>
            ))}
        </div>
    );
}

/**
 * Los filtros de la lista (fase 3.3 y 3.5; panel único en la fase 6):
 * búsqueda por título, pasaje y etiqueta, el panel de filtros, orden y
 * vista. Debajo, los filtros puestos a la vista, cada uno con su ✕. El
 * título y las pestañas suben a la barra única.
 */
export const SermonsToolbar: React.FC<SermonsToolbarProps> = ({ view, tab, series, getSeriesName }) => {
    const { t, i18n } = useTranslation('sermons');
    const enSermones = tab === 'sermons';
    const a = view.archive;
    const enIngles = i18n.language?.split('-')[0] === 'en';
    // Lo que se ve como chip: los mismos filtros que cuenta el botón.
    const puestos: { key: string; label: string; quitar: () => void }[] = [];
    if (enSermones && view.status !== 'all') {
        const k = { draft: 'statusOptions.drafts', published: 'statusOptions.published', archived: 'statusOptions.archived' }[view.status];
        puestos.push({ key: 'status', label: t(k), quitar: () => view.setStatus('all') });
    }
    if (enSermones && a.preached !== 'all') puestos.push({ key: 'preached', label: t(a.preached === 'yes' ? 'archive.preachedYes' : 'archive.preachedNo'), quitar: () => a.setPreached('all') });
    if (enSermones && a.book !== 'all') {
        const b = view.options.books.find((x) => x.id === a.book);
        puestos.push({ key: 'book', label: b ? (enIngles ? b.nameEn : b.name) : a.book, quitar: () => a.setBook('all') });
    }
    if (enSermones && a.year !== 'all') puestos.push({ key: 'year', label: a.year, quitar: () => a.setYear('all') });
    if (enSermones) for (const tg of a.tags) puestos.push({ key: `tag-${tg}`, label: tg, quitar: () => a.toggleTag(tg) });
    if (view.plan !== 'all') puestos.push({ key: 'plan', label: view.plan === 'none' ? t('filtersPanel.noPlan') : getSeriesName(view.plan) ?? t('filtersPanel.plan'), quitar: () => view.setPlan('all') });
    const resultado = enSermones ? view.groups.length : view.studies.length;

    return (
        <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-72">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                    <Input
                        type="search"
                        value={view.search}
                        onChange={(e) => view.setSearch(e.target.value)}
                        placeholder={t('list.searchPlaceholder')}
                        aria-label={t('list.searchLabel')}
                        className="pl-9"
                        data-testid="sermons-search"
                    />
                </div>

                <SermonsFilterPanel
                    state={{ ...a, status: view.status, setStatus: view.setStatus, plan: view.plan, setPlan: view.setPlan }}
                    options={view.options}
                    series={series}
                    counts={view.counts}
                    onlyPlan={!enSermones}
                    activeCount={puestos.length}
                    resultCount={resultado}
                    // «Limpiar» del panel no borra la búsqueda; en Estudios solo hay plan.
                    onClear={enSermones ? view.clearPanelFilters : () => view.setPlan('all')}
                />

                <div className="ml-auto flex items-center gap-2">
                    {enSermones && (
                        <Segmentos
                            label={t('list.sortLabel')}
                            value={view.sort}
                            onChange={view.setSort}
                            items={[
                                { value: 'recent', label: t('list.sortRecent') },
                                { value: 'upcoming', label: t('list.sortUpcoming') },
                                { value: 'canonical', label: t('list.sortCanonical') },
                            ]}
                        />
                    )}
                    <Segmentos
                        label={t('list.viewLabel')}
                        value={view.viewMode}
                        onChange={view.setViewMode}
                        items={[
                            { value: 'grid', label: t('list.viewGrid'), icon: <LayoutGrid className="h-4 w-4" aria-hidden /> },
                            { value: 'table', label: t('list.viewTable'), icon: <List className="h-4 w-4" aria-hidden /> },
                        ]}
                    />
                </div>
            </div>

            {(puestos.length > 0 || view.search.trim() !== '') && (
                <div className="flex flex-wrap items-center gap-1.5" data-testid="sermons-active-filters">
                    {enSermones && (
                        <span className="mr-1 text-sm text-muted-foreground" data-testid="sermons-result-of">
                            {/* El plural va con el total: «1 de 86 sermones». */}
                            {t('filtersPanel.resultOf', { count: view.total, shown: resultado })}
                        </span>
                    )}
                    {puestos.length > 0 && (
                        <ul aria-label={t('filtersPanel.activeLabel')} className="contents">
                            {puestos.map((p) => (
                                <li key={p.key}>
                                    <button
                                        type="button"
                                        onClick={p.quitar}
                                        aria-label={t('filtersPanel.remove', { label: p.label })}
                                        className="inline-flex min-h-7 items-center gap-1 rounded-full border border-primary-text/40 bg-background px-2.5 text-xs font-medium text-primary-text transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:min-h-9"
                                        data-testid={`active-filter-${p.key}`}
                                    >
                                        {p.label}
                                        <X className="h-3 w-3" aria-hidden />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={view.clearFilters} data-testid="sermons-clear-all">
                        {t('list.clearFilters')}
                    </Button>
                </div>
            )}
        </div>
    );
};
