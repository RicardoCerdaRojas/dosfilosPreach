import React from 'react';
import { Filter, LayoutGrid, List, Search } from 'lucide-react';
import type { SermonListSort, SermonSeriesEntity } from '@dosfilos/domain';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useTranslation } from '@/i18n';
import { cn } from '@/lib/utils';
import type { SermonsStatusFilter, SermonsViewMode } from '../../hooks/useSermonsListView';
import { SermonsArchiveFilters, type ArchiveFilterOptions, type ArchiveFilterState } from './SermonsArchiveFilters';

interface SermonsToolbarProps {
    search: string;
    onSearch: (v: string) => void;
    status: SermonsStatusFilter;
    onStatus: (v: SermonsStatusFilter) => void;
    /** El estado no se ofrece en «Estudios en curso»: todos son borradores. */
    showStatus: boolean;
    plan: string;
    onPlan: (v: string) => void;
    series: readonly SermonSeriesEntity[];
    getSeriesName: (id?: string) => string | null;
    sort: SermonListSort;
    onSort: (v: SermonListSort) => void;
    viewMode: SermonsViewMode;
    onViewMode: (v: SermonsViewMode) => void;
    /** Libro, año, etiqueta, predicado (fase 6.2). Solo en Sermones. */
    archive?: { state: ArchiveFilterState; options: ArchiveFilterOptions };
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
 * Los filtros de la lista (fase 3.3 y 3.5): búsqueda por título, pasaje y
 * etiqueta, estado, plan, orden («Recientes» / «Próximos») y vista. El título
 * y las pestañas suben a la barra única; aquí queda solo lo que filtra.
 */
export const SermonsToolbar: React.FC<SermonsToolbarProps> = (p) => {
    const { t } = useTranslation('sermons');
    return (
        <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                    type="search"
                    value={p.search}
                    onChange={(e) => p.onSearch(e.target.value)}
                    placeholder={t('list.searchPlaceholder')}
                    aria-label={t('list.searchLabel')}
                    className="pl-9"
                    data-testid="sermons-search"
                />
            </div>

            {p.showStatus && (
                <Select value={p.status} onValueChange={(v) => p.onStatus(v as SermonsStatusFilter)}>
                    <SelectTrigger className="w-[140px]" aria-label={t('filters.status')}>
                        <SelectValue placeholder={t('filters.status')} />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">{t('statusOptions.all')}</SelectItem>
                        <SelectItem value="draft">{t('statusOptions.drafts')}</SelectItem>
                        <SelectItem value="published">{t('statusOptions.published')}</SelectItem>
                        <SelectItem value="archived">{t('statusOptions.archived')}</SelectItem>
                    </SelectContent>
                </Select>
            )}

            <Select value={p.plan} onValueChange={p.onPlan}>
                <SelectTrigger className="w-[200px]" aria-label={t('filters.plan')}>
                    <Filter className="mr-2 h-4 w-4 flex-shrink-0" aria-hidden />
                    <span className="truncate">
                        {p.plan === 'all' ? t('filters.allPlans') : p.plan === 'none' ? t('filters.noPlan') : p.getSeriesName(p.plan) || t('filters.plan')}
                    </span>
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="all">{t('filters.allPlans')}</SelectItem>
                    <SelectItem value="none">{t('filters.noPlan')}</SelectItem>
                    {p.series.map((s) => (
                        <SelectItem key={s.id} value={s.id}>{s.title}</SelectItem>
                    ))}
                </SelectContent>
            </Select>

            {p.archive && <SermonsArchiveFilters state={p.archive.state} options={p.archive.options} />}

            <div className="ml-auto flex items-center gap-2">
                <Segmentos
                    label={t('list.sortLabel')}
                    value={p.sort}
                    onChange={p.onSort}
                    items={[
                        { value: 'recent', label: t('list.sortRecent') },
                        { value: 'upcoming', label: t('list.sortUpcoming') },
                        { value: 'canonical', label: t('list.sortCanonical') },
                    ]}
                />
                <Segmentos
                    label={t('list.viewLabel')}
                    value={p.viewMode}
                    onChange={p.onViewMode}
                    items={[
                        { value: 'grid', label: t('list.viewGrid'), icon: <LayoutGrid className="h-4 w-4" aria-hidden /> },
                        { value: 'table', label: t('list.viewTable'), icon: <List className="h-4 w-4" aria-hidden /> },
                    ]}
                />
            </div>
        </div>
    );
};
