import React, { useId, useState } from 'react';
import { Lightbulb, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatSermonPassage, normalizeSermonPassages, parseSermonPassage, sermonPassageFromReference, type PassageReference } from '@dosfilos/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PassagePicker } from '@/components/exegesis/PassagePicker';

interface Props {
    /** Lo que se propone (el pasaje del título o de la lectura). */
    suggestion?: string | null;
    submitLabel: string;
    busy?: boolean;
    /** Uno o varios pasajes, ya en la forma de la app. */
    onSubmit: (references: string[]) => void;
}

/**
 * Elegir el pasaje de un sermón (fase 6.1): el MISMO selector que la exégesis
 * —se escribe («heb 12:1-3») o se elige libro, capítulo y versículos— y lo
 * que se guarda es siempre la misma forma («Hebreos 12:1-3»). Antes era texto
 * libre: quedaban «Daniel», «filemon» o «hebreos 12 : 1-3», y no se podía
 * filtrar por libro ni ordenar en orden canónico.
 *
 * Lo que el selector no cubre (el libro solo, «Juan 3:16, 18», varios a la
 * vez) se escribe como texto: se normaliza lo que se reconoce y el resto
 * queda como lo escribió el pastor.
 */
export const SermonPassageForm: React.FC<Props> = ({ suggestion, submitLabel, busy = false, onSubmit }) => {
    const { t } = useTranslation('sermons');
    const id = useId();
    const propuesta = suggestion ? parseSermonPassage(suggestion) : null;
    // La propuesta en la forma de la app («Jn 3:16» → «Juan 3:16»).
    const propuestaTexto = propuesta ? formatSermonPassage(propuesta) : null;
    const [valor, setValor] = useState<PassageReference | null>(propuesta?.ref ?? null);
    // Clave para volver a montar el selector con la propuesta.
    const [vuelta, setVuelta] = useState(0);
    const [comoTexto, setComoTexto] = useState(false);
    const [texto, setTexto] = useState('');
    const resultado = valor ? sermonPassageFromReference(valor) : null;
    const desdeTexto = comoTexto ? normalizeSermonPassages([texto]).references : [];
    const listos = comoTexto ? desdeTexto : resultado ? [resultado] : [];

    return (
        // Un `div`, no un `form`: Enter en el selector confirma el pasaje (lo
        // maneja él) y no debe enviar con el valor anterior.
        <div className="space-y-3" data-testid="sermon-passage-form">
            <div className="space-y-1.5">
                <label htmlFor={id} className="text-sm font-medium">{t('passage.label')}</label>
                {comoTexto ? (
                    <>
                        <Input
                            id={id}
                            value={texto}
                            onChange={(e) => setTexto(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && listos.length && !busy) {
                                    e.preventDefault();
                                    onSubmit(listos);
                                }
                            }}
                            placeholder={t('passage.placeholder')}
                            autoComplete="off"
                            data-testid="sermon-passage-text"
                        />
                        <p className="text-xs text-muted-foreground">{t('passage.help')}</p>
                    </>
                ) : (
                    <>
                        <PassagePicker id={id} key={vuelta} value={valor} onChange={(ref) => setValor(ref)} displayLanguage="es" />
                        {/* El selector trae su propia ayuda; aquí solo se dice cuándo es una propuesta. */}
                        {propuestaTexto && resultado === propuestaTexto && (
                            <p className="text-xs text-muted-foreground" data-testid="sermon-passage-help">{t('passage.suggestedHint')}</p>
                        )}
                    </>
                )}
            </div>
            {!comoTexto && propuesta?.ref && resultado !== propuestaTexto && (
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
                    {t('passage.useSuggestion', { passage: propuestaTexto })}
                </button>
            )}
            <div className="flex items-center justify-between gap-2">
                {comoTexto ? (
                    <button
                        type="button"
                        onClick={() => setComoTexto(false)}
                        className="text-xs font-medium text-primary-text underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        data-testid="sermon-passage-mode"
                    >
                        {t('passage.usePicker')}
                    </button>
                ) : (
                    <span className="flex min-w-0 flex-col items-start gap-0.5">
                        <span className="min-w-0 truncate font-bible text-base font-semibold text-primary-text" aria-live="polite" data-testid="sermon-passage-result">
                            {resultado}
                        </span>
                        <button
                            type="button"
                            onClick={() => {
                                setTexto(resultado ?? (propuesta ? propuestaTexto ?? '' : ''));
                                setComoTexto(true);
                            }}
                            className="text-xs font-medium text-primary-text underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            data-testid="sermon-passage-mode"
                        >
                            {t('passage.typeIt')}
                        </button>
                    </span>
                )}
                <Button type="button" size="sm" disabled={busy || listos.length === 0} onClick={() => listos.length && onSubmit(listos)} data-testid="sermon-passage-save">
                    {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden />}
                    {submitLabel}
                </Button>
            </div>
        </div>
    );
};
