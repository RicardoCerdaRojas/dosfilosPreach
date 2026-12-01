import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** La duración del sermón; se guarda para ESTE sermón (fase 5.3). */
export const TimerSettingsDialog: React.FC<{ open: boolean; onOpenChange: (o: boolean) => void; minutes: number; onSave: (m: number) => void }> = ({ open, onOpenChange, minutes, onSave }) => {
    const { t } = useTranslation('sermonDetail');
    const [valor, setValor] = useState(String(minutes));
    useEffect(() => {
        if (open) setValor(String(minutes));
        // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir.
    }, [open]);
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{t('preachMode.timer.settings')}</DialogTitle>
                </DialogHeader>
                <form
                    className="space-y-4 py-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        onSave(Math.max(1, Math.round(Number(valor) || 30)));
                        onOpenChange(false);
                    }}
                >
                    <div className="space-y-2">
                        <Label htmlFor="preach-minutes">{t('preachMode.timer.duration')}</Label>
                        <Input id="preach-minutes" type="number" min={1} value={valor} onChange={(e) => setValor(e.target.value)} data-testid="preach-minutes" />
                        <p className="text-xs text-muted-foreground">{t('preachMode.timer.savedForSermon')}</p>
                    </div>
                    <Button type="submit" className="w-full">{t('preachMode.timer.saveAndReset')}</Button>
                </form>
            </DialogContent>
        </Dialog>
    );
};
