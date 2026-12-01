import { fromStoredDate } from '@/lib/dateUtils';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useTranslation } from 'react-i18next';
import type { PreachingLog, SermonEntity, SermonSeriesEntity } from '@dosfilos/domain';

interface SermonHistoryDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    sermon: SermonEntity;
    series: SermonSeriesEntity | null;
    onAddLog: () => void;
    /** Corregir un registro (abre el formulario con él). */
    onEditLog: (log: PreachingLog) => void;
    /** Borrar un registro; devuelve true si se borró. */
    onDeleteLog: (log: PreachingLog) => Promise<boolean>;
}

/**
 * El historial de predicaciones (fase 5.2: ahora se corrige y se borra; antes
 * solo se agregaba). Lo más reciente primero. Borrar pide confirmación en el
 * mismo renglón.
 */
export const SermonHistoryDialog: React.FC<SermonHistoryDialogProps> = ({ open, onOpenChange, sermon, series, onAddLog, onEditLog, onDeleteLog }) => {
    const { t, i18n } = useTranslation('sermonDetail');
    const navigate = useNavigate();
    const [confirmando, setConfirmando] = useState<number | null>(null);
    const [borrando, setBorrando] = useState(false);
    const registros = [...(sermon.preachingHistory ?? [])].sort((a, b) => b.date.getTime() - a.date.getTime());

    return (
        <Dialog open={open} onOpenChange={(o) => { setConfirmando(null); onOpenChange(o); }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{t('history.title')}</DialogTitle>
                    <DialogDescription>{t('history.description')}</DialogDescription>
                </DialogHeader>

                <div className="space-y-6 py-4">
                    {series && (
                        <div className="space-y-2 border-b pb-4">
                            <div className="flex items-center gap-2 text-sm font-medium text-primary-text">
                                <BookOpen className="h-4 w-4" aria-hidden />
                                <h3>{t('series.partOf')}</h3>
                            </div>
                            <button type="button" className="text-left text-base font-bold hover:underline" onClick={() => navigate(`/dashboard/plans/${series.id}`)}>
                                {series.title}
                            </button>
                            {series.description && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{series.description}</p>}
                        </div>
                    )}

                    <div className="space-y-3">
                        <div className="flex items-center justify-between">
                            <h4 className="text-sm font-medium text-muted-foreground">{t('history.logTitle')}</h4>
                            <Button variant="ghost" size="sm" onClick={onAddLog}>
                                <Plus className="mr-2 h-4 w-4" aria-hidden />
                                {t('history.addLog')}
                            </Button>
                        </div>

                        {registros.length === 0 ? (
                            <p className="rounded-lg bg-muted/30 py-4 text-center text-sm text-muted-foreground">{t('history.empty')}</p>
                        ) : (
                            <ul className="space-y-2" data-testid="history-list">
                                {registros.map((log, index) => {
                                    const fecha = fromStoredDate(new Date(log.date)).toLocaleDateString(i18n.language, { dateStyle: 'long' });
                                    return (
                                        <li key={`${log.date.getTime()}-${index}`} className="space-y-1 border-l-2 border-primary/30 py-1 pl-3 text-sm">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-medium">{fecha}</span>
                                                <div className="flex items-center gap-1">
                                                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{t('log.minutes', { count: log.durationMinutes })}</span>
                                                    <Button variant="ghost" size="icon" className="h-8 w-8 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11" onClick={() => onEditLog(log)} aria-label={t('log.edit', { date: fecha })} data-testid={`history-edit-${index}`}>
                                                        <Pencil className="h-3.5 w-3.5" aria-hidden />
                                                    </Button>
                                                    <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11" onClick={() => setConfirmando(index)} aria-label={t('log.delete', { date: fecha })} data-testid={`history-delete-${index}`}>
                                                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                                                    </Button>
                                                </div>
                                            </div>
                                            {(log.location || log.occasion) && (
                                                <div className="flex items-center gap-1 text-muted-foreground">
                                                    <MapPin className="h-3 w-3" aria-hidden />
                                                    <span>{[log.location, log.occasion].filter(Boolean).join(' · ')}</span>
                                                </div>
                                            )}
                                            {log.notes && <p className="mt-1 rounded bg-muted/20 p-2 text-xs italic text-muted-foreground">«{log.notes}»</p>}
                                            {confirmando === index && (
                                                <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2">
                                                    <span className="flex-1 text-xs text-foreground">{t('log.confirmDelete')}</span>
                                                    <Button size="sm" variant="ghost" onClick={() => setConfirmando(null)} disabled={borrando}>{t('dialogs.delete.cancel')}</Button>
                                                    <Button
                                                        size="sm"
                                                        variant="destructive"
                                                        disabled={borrando}
                                                        data-testid={`history-confirm-delete-${index}`}
                                                        onClick={async () => {
                                                            setBorrando(true);
                                                            try {
                                                                if (await onDeleteLog(log)) setConfirmando(null);
                                                            } finally {
                                                                setBorrando(false);
                                                            }
                                                        }}
                                                    >
                                                        {t('dialogs.delete.confirm')}
                                                    </Button>
                                                </div>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
};
