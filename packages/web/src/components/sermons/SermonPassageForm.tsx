import React, { useState } from 'react';
import { Lightbulb, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { parseSermonPassage, sermonPassageFromReference, type PassageReference } from '@dosfilos/domain';
import { Button } from '@/components/ui/button';
import { PassagePicker } from '@/components/exegesis/PassagePicker';

interface Props {
    /** Lo que se propone (el pasaje del título o de la lectura). */
    suggestion?: string | null;
    submitLabel: string;
    busy?: boolean;
    onSubmit: (reference: string) => void;
}

/**
 * Elegir el pasaje de un sermón (fase 6.1): el MISMO selector que la exégesis
 * —se escribe («heb 12:1-3») o se elige libro, capítulo y versículos— y lo
 * que se guarda es siempre la misma forma («Hebreos 12:1-3»). Antes era texto
 * libre: quedaban «Daniel», «filemon» o «hebreos 12 : 1-3», y no se podía
 * filtrar por libro ni ordenar en orden canónico.
 */
export const SermonPassageForm: React.FC<Props> = ({ suggestion, submitLabel, busy = false, onSubmit }) => {
    const { t } = useTranslation('sermons');
    const propuesta = suggestion ? parseSermonPassage(suggestion) : null;
    const [valor, setValor] = useState<PassageReference | null>(propuesta?.ref ?? null);
    // Clave para volver a montar el selector con la propuesta.
    const [vuelta, setVuelta] = useState(0);
    const resultado = valor ? sermonPassageFromReference(valor) : null;

    return (
        // Un `div`, no un `form`: Enter en el selector confirma el pasaje (lo
        // maneja él) y no debe enviar con el valor anterior.
        <div className="space-y-3" data-testid="sermon-passage-form">
            <div className="space-y-1.5">
                <p className="text-sm font-medium">{t('passage.label')}</p>
                <PassagePicker key={vuelta} value={valor} onChange={(ref) => setValor(ref)} displayLanguage="es" />
                {/* El selector trae su propia ayuda; aquí solo se dice cuándo es una propuesta. */}
                {propuesta && resultado === suggestion && (
                    <p className="text-xs text-muted-foreground" data-testid="sermon-passage-help">{t('passage.suggestedHint')}</p>
                )}
            </div>
            {propuesta?.ref && resultado !== suggestion && (
                <button
                    type="button"
                    onClick={() => {
                        setValor(propuesta.ref);
                        setVuelta((v) => v + 1);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-info/30 bg-info-subtle px-2.5 py-1 text-xs font-medium text-info-subtle-foreground hover:border-info/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    data-testid="sermon-passage-suggestion"
                >
                    <Lightbulb className="h-3 w-3" aria-hidden />
                    {t('passage.useSuggestion', { passage: suggestion })}
                </button>
            )}
            <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate font-bible text-base font-semibold text-primary-text" aria-live="polite" data-testid="sermon-passage-result">
                    {resultado}
                </span>
                <Button type="button" size="sm" disabled={busy || !resultado} onClick={() => resultado && onSubmit(resultado)} data-testid="sermon-passage-save">
                    {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden />}
                    {submitLabel}
                </Button>
            </div>
        </div>
    );
};
