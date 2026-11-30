import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Trash2, X, Loader2 } from 'lucide-react';
import { useTranslation } from '@/i18n';

interface Props {
    count: number;
    onClear: () => void;
    onDelete: () => void;
    deleting?: boolean;
    /** Pool size shown next to the "select all" affordance. */
    poolSize: number;
    allSelected: boolean;
    onToggleAll: () => void;
}

/**
 * Sticky action bar that surfaces when the user has selected any sermon
 * on the list. Two CTAs — clear selection + bulk delete (with confirm
 * upstream). Kept dumb on purpose: parent owns the delete flow + the
 * dialog so the bar can be reused inside both list tabs without leaking
 * state into a generic component.
 */
export function BulkSelectionBar({ count, onClear, onDelete, deleting = false, poolSize, allSelected, onToggleAll }: Props) {
    const { t } = useTranslation('sermons');
    if (count === 0) return null;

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
            <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={onClear} disabled={deleting}>
                    <X className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                    {t('list.cancelSelection')}
                </Button>
                <Button variant="destructive" size="sm" onClick={onDelete} disabled={deleting} data-testid="sermons-bulk-delete-button">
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
