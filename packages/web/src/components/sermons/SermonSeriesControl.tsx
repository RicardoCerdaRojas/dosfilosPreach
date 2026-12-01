import React, { useEffect, useState } from 'react';
import { ListOrdered, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { seriesService } from '@dosfilos/application';
import { pericopesFreedBySeriesChange, type SermonSeriesEntity } from '@dosfilos/domain';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useSermonQuickEdits } from '@/hooks/use-sermons';
import { cn } from '@/lib/utils';

interface Props {
    sermonId: string;
    userId: string;
    seriesId: string | undefined;
    seriesTitle: string | null;
    onChanged?: () => void;
}

/**
 * La serie del sermón, editable desde el detalle (fase 6.5). Antes solo se
 * podía desde el plan de la serie. Elegir una serie aquí la pone SIN
 * perícopa (para eso está «Asociar a una serie…» en el menú); sacarla
 * («Sin serie») también saca el sermón del plan.
 */
export const SermonSeriesControl: React.FC<Props> = ({ sermonId, userId, seriesId, seriesTitle, onChanged }) => {
    const { t } = useTranslation('sermons');
    const { setSeries, saving } = useSermonQuickEdits();
    const [open, setOpen] = useState(false);
    const [series, setSeriesList] = useState<SermonSeriesEntity[] | null>(null);
    // Cambio que suelta perícopas del plan: se confirma antes (no hay deshacer).
    const [pendiente, setPendiente] = useState<{ id: string | null; libres: number } | null>(null);

    useEffect(() => {
        if (!open || series) return;
        seriesService.getUserSeries(userId).then(setSeriesList).catch(() => setSeriesList([]));
    }, [open, series, userId]);

    const elegir = async (id: string | null, confirmado = false) => {
        const libres = series ? pericopesFreedBySeriesChange([{ id: sermonId, seriesId }], series, id) : 0;
        if (libres > 0 && !confirmado) {
            setPendiente({ id, libres });
            return;
        }
        setPendiente(null);
        try {
            await setSeries(sermonId, id);
            toast.success(t('seriesControl.saved'));
            setOpen(false);
            onChanged?.();
        } catch {
            toast.error(t('seriesControl.failed'));
        }
    };

    return (
        <Popover
            open={open}
            onOpenChange={(o) => {
                if (saving) return;
                setOpen(o);
                if (!o) setPendiente(null);
            }}
        >
            <PopoverTrigger asChild>
                <button
                    type="button"
                    data-testid="sermon-series-trigger"
                    aria-label={`${t('seriesControl.change')}: ${seriesTitle ?? t('seriesControl.none')}`}
                    className={cn(
                        'inline-flex min-h-[32px] max-w-[16rem] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        seriesTitle ? 'border-border bg-card text-foreground hover:bg-muted' : 'border-dashed border-border text-muted-foreground hover:text-foreground',
                    )}
                >
                    <ListOrdered className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span className="truncate">{seriesTitle ?? t('seriesControl.set')}</span>
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 p-1">
                {series === null ? (
                    <div className="flex items-center gap-2 p-2 text-sm text-muted-foreground" role="status">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t('planLink.loading')}
                    </div>
                ) : pendiente ? (
                    <div className="space-y-3 p-2" role="alertdialog" aria-labelledby="sermon-series-detach-text" data-testid="sermon-series-confirm">
                        <p id="sermon-series-detach-text" className="text-sm">
                            {t('seriesControl.detachWarning', { count: pendiente.libres, series: seriesTitle ?? '' })}
                        </p>
                        <div className="flex justify-end gap-2">
                            <Button type="button" variant="ghost" size="sm" onClick={() => setPendiente(null)}>{t('seriesControl.cancel')}</Button>
                            <Button type="button" size="sm" disabled={saving} onClick={() => void elegir(pendiente.id, true)} data-testid="sermon-series-confirm-go">
                                {t('seriesControl.confirm')}
                            </Button>
                        </div>
                    </div>
                ) : (
                    <ul aria-label={t('seriesControl.change')} className="max-h-64 overflow-y-auto">
                        {series.map((s) => (
                            <li key={s.id}>
                                <button type="button" disabled={saving} aria-current={s.id === seriesId ? 'true' : undefined} onClick={() => void elegir(s.id)} className={cn('w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', s.id === seriesId && 'font-semibold')} data-testid={`sermon-series-${s.id}`}>
                                    {s.title}
                                </button>
                            </li>
                        ))}
                        {seriesId && (
                            <li>
                                <button type="button" disabled={saving} onClick={() => void elegir(null)} className="w-full rounded px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="sermon-series-none">
                                    {t('seriesControl.none')}
                                </button>
                            </li>
                        )}
                    </ul>
                )}
            </PopoverContent>
        </Popover>
    );
};
