import React, { useState } from 'react';
import { BookOpen, Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SermonPassageForm } from './SermonPassageForm';

interface Props {
    value: string[];
    onChange: (refs: string[]) => void;
    /** El pasaje que se propone cuando no hay ninguno. */
    suggestion?: string | null;
    disabled?: boolean;
}

/**
 * Los pasajes del sermón en el editor (fase 6.1): fichas que se quitan y
 * «Agregar pasaje» con el selector de la app. Antes era un campo de etiquetas
 * de texto libre (fase 4 lo sacó del engranaje; esta lo vuelve dato).
 */
export const SermonPassagesField: React.FC<Props> = ({ value, onChange, suggestion, disabled = false }) => {
    const { t } = useTranslation('sermons');
    const [open, setOpen] = useState(false);
    return (
        <div className="flex flex-wrap items-center gap-2" data-testid="sermon-passages-field">
            {value.map((r) => (
                <span key={r} className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/5 py-0.5 pl-3 pr-1 font-bible text-[15px] text-primary-text">
                    {r}
                    <button
                        type="button"
                        onClick={() => onChange(value.filter((x) => x !== r))}
                        disabled={disabled}
                        className="rounded-full p-1 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:p-2"
                        aria-label={t('passage.remove', { passage: r })}
                    >
                        <X className="h-3 w-3" aria-hidden />
                    </button>
                </span>
            ))}
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 rounded-full" disabled={disabled} data-testid="sermon-passages-add">
                        {value.length ? <Plus className="h-3.5 w-3.5" aria-hidden /> : <BookOpen className="h-3.5 w-3.5" aria-hidden />}
                        {t('passage.add')}
                    </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-[28rem] max-w-[calc(100vw-2rem)]">
                    <SermonPassageForm
                        suggestion={value.length === 0 ? suggestion : null}
                        submitLabel={t('passage.addOne')}
                        onSubmit={(refs) => {
                            // Solo se suma lo nuevo: los pasajes que ya estaban no se tocan.
                            onChange([...value, ...refs.filter((r) => !value.includes(r))]);
                            setOpen(false);
                        }}
                    />
                </PopoverContent>
            </Popover>
        </div>
    );
};
