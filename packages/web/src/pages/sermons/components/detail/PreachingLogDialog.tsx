import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PreachingLog } from '@dosfilos/domain';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { parseLocalDate, todayLocalInput } from '@/lib/dateUtils';
import { sermonDayInputValue } from '@/lib/sermonDates';

const CLAVE_LUGAR = 'dosfilos.preach.lastLocation';

/** El último lugar donde se predicó, en este navegador (fase 5.2). */
export function lastPreachingLocation(): string {
    try {
        return window.localStorage.getItem(CLAVE_LUGAR) ?? '';
    } catch {
        return '';
    }
}
function recordarLugar(lugar: string) {
    try {
        if (lugar.trim()) window.localStorage.setItem(CLAVE_LUGAR, lugar.trim());
    } catch {
        /* sin almacenamiento */
    }
}

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description?: string;
    /** El registro a editar, o lo que se propone (fecha, duración del cronómetro). */
    initial?: Partial<PreachingLog>;
    submitLabel: string;
    /** Devuelve true si se guardó (el diálogo se cierra). */
    onSubmit: (log: PreachingLog) => Promise<boolean>;
    /** Un segundo botón («Salir sin registrar»). */
    secondary?: { label: string; onClick: () => void };
    /** Se corrige un registro existente: no se propone el último lugar. */
    editing?: boolean;
}

/**
 * Registrar una predicación: el mismo formulario para agregar, corregir y
 * registrar al terminar de predicar (fase 5.2). Fecha (día local), lugar (se
 * recuerda el último), ocasión, duración y notas.
 */
export const PreachingLogDialog: React.FC<Props> = ({ open, onOpenChange, title, description, initial, submitLabel, onSubmit, secondary, editing = false }) => {
    const { t } = useTranslation('sermonDetail');
    const [date, setDate] = useState('');
    const [location, setLocation] = useState('');
    const [occasion, setOccasion] = useState('');
    const [duration, setDuration] = useState('45');
    const [notes, setNotes] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        setDate(initial?.date ? sermonDayInputValue(initial.date) : todayLocalInput());
        // El último lugar se propone en un registro NUEVO; al corregir uno sin lugar, queda sin lugar.
        setLocation(initial?.location ?? (editing ? '' : lastPreachingLocation()));
        setOccasion(initial?.occasion ?? '');
        setDuration(String(initial?.durationMinutes ?? 45));
        setNotes(initial?.notes ?? '');
        // Solo al abrir: lo inicial se toma una vez (un redibujo de la página no
        // puede borrar lo que el pastor está escribiendo).
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const enviar = async () => {
        setSaving(true);
        try {
            const log: PreachingLog = {
                // Día local: `new Date('2026-11-29')` es medianoche UTC (revisión 2026-11-30).
                date: parseLocalDate(date) ?? new Date(),
                location: location.trim(),
                durationMinutes: Math.max(0, parseInt(duration) || 0),
                ...(notes.trim() ? { notes: notes.trim() } : {}),
                ...(occasion.trim() ? { occasion: occasion.trim() } : {}),
            };
            if (await onSubmit(log)) {
                recordarLugar(log.location);
                onOpenChange(false);
            }
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    {description && <DialogDescription>{description}</DialogDescription>}
                </DialogHeader>
                <form
                    className="space-y-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void enviar();
                    }}
                >
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label htmlFor="log-date">{t('dialogs.log.date')}</Label>
                            <Input id="log-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required data-testid="log-date" />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="log-duration">{t('dialogs.log.duration')}</Label>
                            <Input id="log-duration" type="number" min={0} value={duration} onChange={(e) => setDuration(e.target.value)} data-testid="log-duration" />
                        </div>
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="log-location">{t('dialogs.log.location')}</Label>
                        <Input id="log-location" value={location} onChange={(e) => setLocation(e.target.value)} placeholder={t('dialogs.log.locationPlaceholder')} data-testid="log-location" />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="log-occasion">{t('log.occasion')}</Label>
                        <Input id="log-occasion" value={occasion} onChange={(e) => setOccasion(e.target.value)} placeholder={t('log.occasionPlaceholder')} data-testid="log-occasion" />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="log-notes">{t('dialogs.log.notes')}</Label>
                        <Textarea id="log-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder={t('dialogs.log.notesPlaceholder')} />
                    </div>
                    <DialogFooter className="gap-2 sm:gap-0">
                        {secondary && (
                            <Button type="button" variant="ghost" onClick={secondary.onClick} disabled={saving} data-testid="log-secondary">
                                {secondary.label}
                            </Button>
                        )}
                        <Button type="submit" disabled={saving || !date} data-testid="log-submit">
                            {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
                            {submitLabel}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
