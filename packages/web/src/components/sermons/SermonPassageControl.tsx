import React, { useMemo, useState } from 'react';
import { BookOpen, Lightbulb, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { suggestSermonPassage } from '@dosfilos/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useSermonPassage } from '@/hooks/use-sermons';
import { cn } from '@/lib/utils';

interface Props {
    sermon: { id: string; title: string; content: string };
    className?: string;
}

/**
 * «Agregar pasaje» en el detalle de un sermón que no lo tiene (fase 4, pedido
 * del fundador: la lista decía «Falta: pasaje» y el campo estaba escondido en
 * el engranaje del editor). Propone el pasaje que encuentra en el título o en
 * la lectura del texto (`suggestSermonPassage`); el pastor lo confirma o lo
 * escribe. Guarda solo ese campo. Varios pasajes, separados con «;».
 */
export const SermonPassageControl: React.FC<Props> = ({ sermon, className }) => {
    const { t } = useTranslation('sermons');
    const { save, saving } = useSermonPassage();
    const [open, setOpen] = useState(false);
    const [valor, setValor] = useState('');
    const sugerido = useMemo(() => suggestSermonPassage(sermon), [sermon.title, sermon.content]);

    const guardar = async (texto: string) => {
        const refs = texto.split(';').map((r) => r.trim()).filter(Boolean);
        if (refs.length === 0) return;
        try {
            await save(sermon.id, refs);
            toast.success(t('passage.saved'));
            setOpen(false);
        } catch {
            toast.error(t('passage.failed'));
        }
    };

    return (
        <Popover
            open={open}
            onOpenChange={(o) => {
                if (saving) return;
                if (o) setValor(sugerido ?? '');
                setOpen(o);
            }}
        >
            <PopoverTrigger asChild>
                <button
                    type="button"
                    data-testid="sermon-passage-trigger"
                    className={cn(
                        'inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-dashed border-warning/60 px-3 py-1 text-xs font-medium text-warning-subtle-foreground transition-colors',
                        'hover:bg-warning-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        className,
                    )}
                >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden />
                    {t('passage.add')}
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80">
                <form
                    className="space-y-3"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void guardar(valor);
                    }}
                >
                    <div className="space-y-1.5">
                        <Label htmlFor={`passage-${sermon.id}`}>{t('passage.label')}</Label>
                        <Input
                            id={`passage-${sermon.id}`}
                            value={valor}
                            onChange={(e) => setValor(e.target.value)}
                            placeholder={t('passage.placeholder')}
                            className="font-bible text-base"
                            data-testid="sermon-passage-input"
                        />
                        <p className="text-xs text-muted-foreground" data-testid="sermon-passage-help">
                            {sugerido && valor.trim() === sugerido ? t('passage.suggestedHint') : t('passage.help')}
                        </p>
                    </div>
                    {sugerido && valor.trim() !== sugerido && (
                        <button
                            type="button"
                            onClick={() => setValor(sugerido)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-info/30 bg-info-subtle px-2.5 py-1 text-xs font-medium text-info-subtle-foreground hover:border-info/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            data-testid="sermon-passage-suggestion"
                        >
                            <Lightbulb className="h-3 w-3" aria-hidden />
                            {t('passage.useSuggestion', { passage: sugerido })}
                        </button>
                    )}
                    <div className="flex justify-end">
                        <Button type="submit" size="sm" disabled={saving || !valor.trim()} data-testid="sermon-passage-save">
                            {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden />}
                            {t('passage.save')}
                        </Button>
                    </div>
                </form>
            </PopoverContent>
        </Popover>
    );
};
