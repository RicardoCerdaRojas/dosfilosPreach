import React, { useMemo, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { suggestSermonPassage } from '@dosfilos/domain';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useSermonPassage } from '@/hooks/use-sermons';
import { cn } from '@/lib/utils';
import { SermonPassageForm } from './SermonPassageForm';

interface Props {
    sermon: { id: string; title: string; content: string };
    className?: string;
}

/**
 * «Agregar pasaje» en el detalle de un sermón que no lo tiene (fase 4, pedido
 * del fundador). Desde la fase 6.1 se elige con el selector de pasajes de la
 * app (libro, capítulo, versículos), con la propuesta del título o de la
 * lectura ya puesta. Guarda solo ese campo.
 */
export const SermonPassageControl: React.FC<Props> = ({ sermon, className }) => {
    const { t } = useTranslation('sermons');
    const { save, saving } = useSermonPassage();
    const [open, setOpen] = useState(false);
    const sugerido = useMemo(() => suggestSermonPassage(sermon), [sermon.title, sermon.content]);

    return (
        <Popover open={open} onOpenChange={(o) => !saving && setOpen(o)}>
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
            <PopoverContent align="start" className="w-[22rem] max-w-[calc(100vw-2rem)]">
                <SermonPassageForm
                    suggestion={sugerido}
                    submitLabel={t('passage.save')}
                    busy={saving}
                    onSubmit={async (ref) => {
                        try {
                            await save(sermon.id, [ref]);
                            toast.success(t('passage.saved'));
                            setOpen(false);
                        } catch {
                            toast.error(t('passage.failed'));
                        }
                    }}
                />
            </PopoverContent>
        </Popover>
    );
};
