import React from 'react';
import { AlertCircle, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n';
import type { SermonsViewMode } from '../../hooks/useSermonsListView';

/**
 * Los estados de la lista (fase 3.5): esqueletos con la forma de lo que va a
 * aparecer —antes, un círculo girando en media página—, un error que se puede
 * reintentar —antes no había— y «sin resultados» con «Limpiar filtros».
 */
export const SermonsListSkeleton: React.FC<{ viewMode: SermonsViewMode }> = ({ viewMode }) => {
    const { t } = useTranslation('sermons');
    const barra = (w: string, h = 'h-3') => <div className={`${h} ${w} rounded bg-muted motion-safe:animate-pulse`} />;
    return (
        <div role="status" aria-live="polite" data-testid="sermons-skeleton" className="space-y-4">
            <span className="sr-only">{t('loading')}</span>
            {viewMode === 'table' ? (
                <div className="divide-y rounded-xl border bg-card">
                    {Array.from({ length: 6 }, (_, i) => (
                        <div key={i} className="flex items-center gap-4 p-4">
                            {barra('w-5', 'h-5')}
                            <div className="flex-1 space-y-2">{barra('w-24')}{barra('w-2/3', 'h-4')}</div>
                            {barra('w-16')}
                            {barra('w-20', 'h-5')}
                        </div>
                    ))}
                </div>
            ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                    {Array.from({ length: 6 }, (_, i) => (
                        <div key={i} className="space-y-3 rounded-xl border bg-card p-5">
                            <div className="flex justify-between">{barra('w-28', 'h-4')}{barra('w-20', 'h-5')}</div>
                            {barra('w-4/5', 'h-5')}
                            {barra('w-1/2')}
                            <div className="pt-6">{barra('w-1/3')}</div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export const SermonsListError: React.FC<{ onRetry: () => void }> = ({ onRetry }) => {
    const { t } = useTranslation('sermons');
    return (
        <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-destructive/30 bg-card p-8 text-center" data-testid="sermons-error">
            <AlertCircle className="h-6 w-6 text-destructive" aria-hidden />
            <p className="text-sm text-foreground">{t('list.error')}</p>
            <Button variant="outline" size="sm" onClick={onRetry}>
                <RotateCw className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                {t('list.retry')}
            </Button>
        </div>
    );
};

export const SermonsNoResults: React.FC<{ message: string; onClear?: () => void }> = ({ message, onClear }) => {
    const { t } = useTranslation('sermons');
    return (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-card p-8 text-center" data-testid="sermons-no-results">
            <p className="text-sm text-muted-foreground">{message}</p>
            {onClear && (
                <Button variant="outline" size="sm" onClick={onClear} data-testid="sermons-clear-filters">
                    {t('list.clearFilters')}
                </Button>
            )}
        </div>
    );
};
