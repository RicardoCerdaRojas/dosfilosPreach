import React, { useState } from 'react';
import { CalendarDays, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useSermonSchedule } from '@/hooks/use-sermons';
import { formatSermonDay, formatSermonDayLong, sermonDayInputValue } from '@/lib/sermonDates';
import { cn } from '@/lib/utils';

interface SermonScheduleControlProps {
    sermonId: string;
    scheduledDate: Date | undefined;
    /** Después de guardar (el detalle recarga su sermón). */
    onSaved?: () => void;
    className?: string;
}

/**
 * La fecha de predicación, editable donde se mira el sermón (fase 3.1). Antes
 * solo se ponía desde el planificador de series: 21 de 244 sermones tenían
 * fecha. Guarda en el acto y solo ese campo (no pasa por el formulario del
 * editor, así no choca con lo que se esté escribiendo).
 *
 * El día se guarda a medianoche LOCAL (ver `useSermonSchedule`):
 * `new Date('2026-12-06')` es medianoche UTC y en Chile se leía como el sábado.
 */
export const SermonScheduleControl: React.FC<SermonScheduleControlProps> = ({ sermonId, scheduledDate, onSaved, className }) => {
    const { t, i18n } = useTranslation('sermons');
    const { save, saving } = useSermonSchedule();
    const [open, setOpen] = useState(false);
    const [valor, setValor] = useState('');
    const corta = formatSermonDay(scheduledDate, i18n.language);
    const larga = formatSermonDayLong(scheduledDate, i18n.language);

    const guardar = async (dia: string | null) => {
        try {
            await save(sermonId, dia);
            toast.success(dia ? t('schedule.saved') : t('schedule.removed'));
            setOpen(false);
            onSaved?.();
        } catch {
            toast.error(t('schedule.failed'));
        }
    };

    return (
        <Popover
            open={open}
            onOpenChange={(o) => {
                if (saving) return;
                if (o) setValor(sermonDayInputValue(scheduledDate));
                setOpen(o);
            }}
        >
            <PopoverTrigger asChild>
                <button
                    type="button"
                    data-testid="sermon-schedule-trigger"
                    aria-label={`${t('schedule.change')}: ${larga ?? t('schedule.none')}`}
                    className={cn(
                        'inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        corta ? 'border-border bg-card text-foreground hover:bg-muted' : 'border-dashed border-border text-muted-foreground hover:text-foreground',
                        className,
                    )}
                >
                    <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                    {corta ?? t('schedule.set')}
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 space-y-3">
                <form
                    className="space-y-3"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (valor) void guardar(valor);
                    }}
                >
                    <div className="space-y-1.5">
                        <Label htmlFor={`schedule-${sermonId}`}>{t('schedule.label')}</Label>
                        <Input id={`schedule-${sermonId}`} type="date" value={valor} onChange={(e) => setValor(e.target.value)} data-testid="sermon-schedule-input" />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                        {scheduledDate ? (
                            <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => void guardar(null)} data-testid="sermon-schedule-remove">
                                {t('schedule.remove')}
                            </Button>
                        ) : <span />}
                        <Button type="submit" size="sm" disabled={saving || !valor} data-testid="sermon-schedule-save">
                            {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden />}
                            {t('schedule.save')}
                        </Button>
                    </div>
                </form>
            </PopoverContent>
        </Popover>
    );
};
