import { useTranslation } from 'react-i18next';
import { ExternalLink } from 'lucide-react';
import { FichaCaja } from '../FichaPiezas';
import { EntradaDeLexico } from './EntradaDeLexico';
import { useLexiconArticles } from './useLexiconArticles';
import { enlaceLogeion } from './lexiconVista';

/**
 * «En el léxico» en la ficha de palabra (fase 5c): Abbott-Smith para el
 * griego, el BDB para el hebreo, en inglés y tal como los imprimieron. En el
 * BDB cada entrada dice si es completa o solo el esquema de sentidos (D13).
 * No se imprime: en papel irían las entradas de todas las palabras.
 */
export function BloqueLexico({ idioma, claves, lema }: { idioma: 'gr' | 'he'; claves: readonly string[]; lema?: string }) {
    const { t } = useTranslation('languageStructure');
    const r = useLexiconArticles(idioma, claves);
    const griego = idioma === 'gr';
    // Hebreo sin entrada: nada que decir (11 números de Strong, unas 24 palabras del AT).
    if (!griego && r.estado === 'listo' && !r.entradas.length) return null;

    const pie = (
        <div className="flex flex-col gap-1">
            <span>{griego ? t('wordFicha.lexicon.attributionGreek') : t('wordFicha.lexicon.attributionHebrew')}</span>
            {griego && lema && (
                <a href={enlaceLogeion(lema)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 items-center gap-1 self-start font-semibold text-primary-text hover:underline">
                    {t('wordFicha.lexicon.logeion')}
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
            )}
        </div>
    );

    return (
        <div className="print:hidden" data-testid={`lexico-${idioma}`}>
            <FichaCaja titulo={`${griego ? t('wordFicha.lexicon.titleGreek') : t('wordFicha.lexicon.titleHebrew')} (${t('wordFicha.lexicon.inEnglish')})`} pie={pie}>
                {r.estado === 'cargando' && <p className="m-0 text-[13px] text-muted-foreground">{t('wordFicha.lexicon.loading')}</p>}
                {r.estado === 'error' && <p className="m-0 text-[13px] text-muted-foreground" role="status">{t('wordFicha.lexicon.error')}</p>}
                {r.estado === 'listo' && !r.entradas.length && <p className="m-0 text-[13px] text-muted-foreground">{t('wordFicha.lexicon.noGreekEntry')}</p>}
                {r.estado === 'listo' && (
                    <div className="flex flex-col gap-3">
                        {r.entradas.map((e) => (
                            <div key={e.id} className="flex flex-col gap-1.5">
                                {!griego && (
                                    <span className="self-start rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                                        {e.estado === 'esquema' ? t('wordFicha.lexicon.outline') : t('wordFicha.lexicon.complete')}
                                    </span>
                                )}
                                {/* Visible, no en un `title`: con teclado o en el teléfono un `title` no se lee. */}
                                {!griego && e.estado === 'esquema' && <p className="m-0 text-[12px] text-muted-foreground">{t('wordFicha.lexicon.outlineNote')}</p>}
                                <EntradaDeLexico entrada={e} />
                            </div>
                        ))}
                    </div>
                )}
            </FichaCaja>
        </div>
    );
}
