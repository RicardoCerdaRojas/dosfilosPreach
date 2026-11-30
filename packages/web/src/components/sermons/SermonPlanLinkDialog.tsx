import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { seriesService } from '@dosfilos/application';
import { pericopeOptions, type SermonSeriesEntity } from '@dosfilos/domain';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

export interface PlanLinkChoice {
    seriesId: string;
    plannedSermonId: string;
    /** «Serie · Semana 3 · Jonás 1:4-16», para mostrar lo elegido. */
    label: string;
}

interface SermonPlanLinkDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    userId: string;
    /**
     * El sermón a asociar. Sin él (un sermón que todavía no se creó) el
     * diálogo solo ELIGE y devuelve la elección; quien llama asocia después.
     */
    sermonId: string | null;
    onDone: (choice: PlanLinkChoice) => void;
}

/**
 * Asociar un sermón a una perícopa del plan de una serie (D6, fase 2.7):
 * para los sermones escritos o conseguidos fuera de Preach. Se ofrecen las
 * series con plan; una perícopa ocupada por otro sermón se puede elegir, pero
 * el botón dice que lo reemplaza.
 */
export const SermonPlanLinkDialog: React.FC<SermonPlanLinkDialogProps> = ({ open, onOpenChange, userId, sermonId, onDone }) => {
    const { t } = useTranslation('sermons');
    const [series, setSeries] = useState<SermonSeriesEntity[] | null>(null);
    const [seriesId, setSeriesId] = useState<string>('');
    const [plannedId, setPlannedId] = useState<string>('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        let vivo = true;
        setSeries(null);
        seriesService
            .getUserSeries(userId)
            .then((l) => vivo && setSeries(l.filter((s) => (s.metadata?.plannedSermons?.length ?? 0) > 0)))
            .catch(() => vivo && setSeries([]));
        return () => { vivo = false; };
    }, [open, userId]);

    const elegida = series?.find((s) => s.id === seriesId) ?? null;
    const opciones = useMemo(() => (elegida ? pericopeOptions(elegida, sermonId) : []), [elegida, sermonId]);
    const pericopa = opciones.find((o) => o.id === plannedId) ?? null;

    const confirmar = async () => {
        if (!elegida || !pericopa) return;
        const choice: PlanLinkChoice = {
            seriesId: elegida.id,
            plannedSermonId: pericopa.id,
            label: t('planLink.choiceLabel', { series: elegida.title, week: pericopa.week, passage: pericopa.passage || pericopa.title }),
        };
        if (!sermonId) {
            onDone(choice);
            onOpenChange(false);
            return;
        }
        setSaving(true);
        try {
            await seriesService.linkSermonToPericope(choice.seriesId, choice.plannedSermonId, sermonId);
            toast.success(t('planLink.linked'));
            onDone(choice);
            onOpenChange(false);
        } catch {
            toast.error(t('planLink.failed'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>{t('planLink.title')}</DialogTitle>
                    <DialogDescription>{t('planLink.description')}</DialogDescription>
                </DialogHeader>

                {series === null ? (
                    <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t('planLink.loading')}
                    </div>
                ) : series.length === 0 ? (
                    <p className="py-4 text-sm text-muted-foreground">{t('planLink.noPlans')}</p>
                ) : (
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="plan-link-series">{t('planLink.series')}</Label>
                            <Select value={seriesId} onValueChange={(v) => { setSeriesId(v); setPlannedId(''); }}>
                                <SelectTrigger id="plan-link-series"><SelectValue placeholder={t('planLink.seriesPlaceholder')} /></SelectTrigger>
                                <SelectContent>
                                    {series.map((s) => <SelectItem key={s.id} value={s.id}>{s.title}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        {elegida && (
                            <div className="space-y-2">
                                <p id="plan-link-pericope-label" className="text-sm font-medium">{t('planLink.pericope')}</p>
                                <ul className="max-h-64 space-y-1 overflow-y-auto pr-1" role="radiogroup" aria-labelledby="plan-link-pericope-label">
                                    {opciones.map((o) => (
                                        <li key={o.id} role="none">
                                            <button
                                                type="button"
                                                role="radio"
                                                aria-checked={plannedId === o.id}
                                                data-testid={`plan-link-pericope-${o.id}`}
                                                onClick={() => setPlannedId(o.id)}
                                                className={cn(
                                                    'w-full rounded-md border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                                    plannedId === o.id ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted',
                                                )}
                                            >
                                                <span className="font-medium">{t('planLink.week', { week: o.week })}</span>
                                                {' · '}
                                                {o.passage || o.title}
                                                {o.occupiedBy && <span className="ml-2 text-xs text-muted-foreground">{t('planLink.occupied')}</span>}
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                        {pericopa?.occupiedBy && (
                            <p className="text-sm text-foreground" role="note" data-testid="plan-link-replace-note">{t('planLink.replaceNote')}</p>
                        )}
                    </div>
                )}

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>{t('planLink.cancel')}</Button>
                    <Button
                        onClick={() => void confirmar()}
                        disabled={!pericopa || saving}
                        variant={pericopa?.occupiedBy ? 'destructive' : 'default'}
                        data-testid="plan-link-confirm"
                    >
                        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                        {pericopa?.occupiedBy ? t('planLink.replace') : t('planLink.confirm')}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
