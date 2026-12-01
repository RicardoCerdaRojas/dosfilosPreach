import React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useTranslation } from '@/i18n';

export interface ArchiveFilterState {
    book: string;
    setBook: (v: string) => void;
    year: string;
    setYear: (v: string) => void;
    tag: string;
    setTag: (v: string) => void;
    preached: 'all' | 'yes' | 'no';
    setPreached: (v: 'all' | 'yes' | 'no') => void;
    active: number;
}

export interface ArchiveFilterOptions {
    books: { id: string; name: string; nameEn?: string }[];
    years: number[];
    tags: string[];
}

const SELECT = 'h-10 w-full rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Los filtros del archivo de años (fase 6.2): libro, año, etiqueta y si se
 * predicó. Las opciones son las de los sermones del pastor (no los 66
 * libros). En un globo para no llenar la barra; el botón dice cuántos hay.
 */
export const SermonsArchiveFilters: React.FC<{ state: ArchiveFilterState; options: ArchiveFilterOptions }> = ({ state, options }) => {
    const { t, i18n } = useTranslation('sermons');
    const enIngles = i18n.language?.split('-')[0] === 'en';
    const limpiar = () => {
        state.setBook('all');
        state.setYear('all');
        state.setTag('all');
        state.setPreached('all');
    };
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button variant="outline" className="gap-2" data-testid="sermons-archive-filters">
                    <SlidersHorizontal className="h-4 w-4" aria-hidden />
                    {t('archive.title')}
                    {state.active > 0 && (
                        <>
                            <span className="rounded-full bg-primary-solid px-1.5 text-xs font-semibold text-primary-foreground" aria-hidden>
                                {state.active}
                            </span>
                            <span className="sr-only">{t('archive.active', { count: state.active })}</span>
                        </>
                    )}
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 space-y-3">
                <div className="space-y-1.5">
                    <Label htmlFor="archive-book">{t('archive.book')}</Label>
                    <select id="archive-book" className={SELECT} value={state.book} onChange={(e) => state.setBook(e.target.value)} data-testid="archive-book">
                        <option value="all">{t('archive.allBooks')}</option>
                        {options.books.map((b) => <option key={b.id} value={b.id}>{enIngles && b.nameEn ? b.nameEn : b.name}</option>)}
                    </select>
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor="archive-year">{t('archive.year')}</Label>
                    <select id="archive-year" className={SELECT} value={state.year} onChange={(e) => state.setYear(e.target.value)} data-testid="archive-year">
                        <option value="all">{t('archive.allYears')}</option>
                        {options.years.map((y) => <option key={y} value={String(y)}>{y}</option>)}
                    </select>
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor="archive-tag">{t('archive.tag')}</Label>
                    <select id="archive-tag" className={SELECT} value={state.tag} onChange={(e) => state.setTag(e.target.value)} data-testid="archive-tag">
                        <option value="all">{t('archive.allTags')}</option>
                        {options.tags.map((tg) => <option key={tg} value={tg}>{tg}</option>)}
                    </select>
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor="archive-preached">{t('archive.preached')}</Label>
                    <select id="archive-preached" className={SELECT} value={state.preached} onChange={(e) => state.setPreached(e.target.value as 'all' | 'yes' | 'no')} data-testid="archive-preached">
                        <option value="all">{t('archive.preachedAll')}</option>
                        <option value="yes">{t('archive.preachedYes')}</option>
                        <option value="no">{t('archive.preachedNo')}</option>
                    </select>
                </div>
                {state.active > 0 && (
                    <Button variant="ghost" size="sm" className="w-full" onClick={limpiar}>
                        {t('list.clearFilters')}
                    </Button>
                )}
            </PopoverContent>
        </Popover>
    );
};
