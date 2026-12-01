import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Archive, ListOrdered, Tag, Trash2, X, Loader2 } from 'lucide-react';
import { useTranslation } from '@/i18n';

/** Archivar, serie y etiqueta en lote (fase 6.4). Sin esto, solo se puede borrar. */
export interface BulkExtraActions {
    busy: boolean;
    onArchive: () => void;
    series: readonly { id: string; title: string }[];
    onAssignSeries: (seriesId: string | null) => void;
    /** Perícopas del plan que quedan libres si la selección pasa a esa serie. */
    pericopesFreed: (seriesId: string | null) => number;
    onTag: (tag: string) => void;
}

interface Props {
    count: number;
    onClear: () => void;
    onDelete: () => void;
    deleting?: boolean;
    /** Pool size shown next to the "select all" affordance. */
    poolSize: number;
    allSelected: boolean;
    onToggleAll: () => void;
    extra?: BulkExtraActions;
}

/**
 * Sticky action bar that surfaces when the user has selected any sermon
 * on the list. Two CTAs — clear selection + bulk delete (with confirm
 * upstream). Kept dumb on purpose: parent owns the delete flow + the
 * dialog so the bar can be reused inside both list tabs without leaking
 * state into a generic component.
 */
export function BulkSelectionBar({ count, onClear, onDelete, deleting = false, poolSize, allSelected, onToggleAll, extra }: Props) {
    const { t } = useTranslation('sermons');
    const [etiqueta, setEtiqueta] = useState('');
    const [serieAbierta, setSerieAbierta] = useState(false);
    // Cambio de serie que suelta perícopas: se confirma antes (no hay deshacer).
    const [pendiente, setPendiente] = useState<{ id: string | null; libres: number } | null>(null);
    const ocupado = deleting || !!extra?.busy;
    if (count === 0) return null;
    const asignar = (id: string | null, confirmado = false) => {
        if (!extra || extra.busy) return;
        const libres = extra.pericopesFreed(id);
        if (libres > 0 && !confirmado) {
            setPendiente({ id, libres });
            return;
        }
        setPendiente(null);
        setSerieAbierta(false);
        extra.onAssignSeries(id);
    };

    return (
        <div
            className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card/95 px-3 py-2 shadow-sm backdrop-blur"
            data-testid="sermons-bulk-selection-bar"
        >
            <div className="flex items-center gap-3">
                <Checkbox
                    checked={allSelected}
                    onCheckedChange={onToggleAll}
                    aria-label={allSelected ? t('list.unselectAll') : t('list.selectAll')}
                />
                <span className="text-sm font-medium" aria-live="polite">
                    {t('list.selectedOf', { count, total: poolSize })}
                </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                {extra && (
                    <>
                        <Button variant="outline" size="sm" onClick={extra.onArchive} disabled={ocupado} data-testid="bulk-archive">
                            {extra.busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden /> : <Archive className="mr-1.5 h-3.5 w-3.5" aria-hidden />}
                            {t('bulk.archive')}
                        </Button>
                        <Popover
                            open={serieAbierta}
                            onOpenChange={(o) => {
                                setSerieAbierta(o);
                                if (!o) setPendiente(null);
                            }}
                        >
                            <PopoverTrigger asChild>
                                <Button variant="outline" size="sm" disabled={ocupado} data-testid="bulk-series">
                                    <ListOrdered className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                                    {t('bulk.series')}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent align="end" className="w-64 p-1">
                                {pendiente ? (
                                    <div className="space-y-3 p-2" role="alertdialog" aria-labelledby="bulk-series-detach-text" data-testid="bulk-series-confirm">
                                        <p id="bulk-series-detach-text" className="text-sm">{t('bulk.detachWarning', { count: pendiente.libres })}</p>
                                        <div className="flex justify-end gap-2">
                                            <Button type="button" variant="ghost" size="sm" onClick={() => setPendiente(null)}>{t('bulk.cancel')}</Button>
                                            <Button type="button" size="sm" disabled={ocupado} onClick={() => asignar(pendiente.id, true)} data-testid="bulk-series-confirm-go">
                                                {t('bulk.confirm')}
                                            </Button>
                                        </div>
                                    </div>
                                ) : (
                                    <ul aria-label={t('bulk.series')} className="max-h-64 overflow-y-auto">
                                        {extra.series.map((s) => (
                                            <li key={s.id}>
                                                <button type="button" disabled={ocupado} className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => asignar(s.id)} data-testid={`bulk-series-${s.id}`}>
                                                    {s.title}
                                                </button>
                                            </li>
                                        ))}
                                        <li>
                                            <button type="button" disabled={ocupado} className="w-full rounded px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => asignar(null)} data-testid="bulk-series-none">
                                                {t('bulk.noSeries')}
                                            </button>
                                        </li>
                                    </ul>
                                )}
                            </PopoverContent>
                        </Popover>
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button variant="outline" size="sm" disabled={ocupado} data-testid="bulk-tag">
                                    <Tag className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                                    {t('bulk.tag')}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent align="end" className="w-64">
                                <form
                                    className="flex gap-2"
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        if (!etiqueta.trim() || extra.busy) return;
                                        extra.onTag(etiqueta.trim());
                                        setEtiqueta('');
                                    }}
                                >
                                    <Input value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} placeholder={t('bulk.tagPlaceholder')} aria-label={t('bulk.tag')} data-testid="bulk-tag-input" />
                                    <Button type="submit" size="sm" disabled={!etiqueta.trim() || ocupado} data-testid="bulk-tag-apply">{t('bulk.apply')}</Button>
                                </form>
                            </PopoverContent>
                        </Popover>
                    </>
                )}
                <Button variant="ghost" size="sm" onClick={onClear} disabled={ocupado}>
                    <X className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                    {t('list.cancelSelection')}
                </Button>
                <Button variant="destructive" size="sm" onClick={onDelete} disabled={ocupado} data-testid="sermons-bulk-delete-button">
                    {deleting ? (
                        <>
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden />
                            {t('list.deleting')}
                        </>
                    ) : (
                        <>
                            <Trash2 className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                            {t('list.deleteSelected', { count })}
                        </>
                    )}
                </Button>
            </div>
        </div>
    );
}
