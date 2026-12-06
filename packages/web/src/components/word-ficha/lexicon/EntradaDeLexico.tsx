import React from 'react';
import { useTranslation } from 'react-i18next';
import type { LexiconArticle, LexiconPart, LexiconRun } from '@dosfilos/domain';
import { partesDelResumen, SANGRIA } from './lexiconVista';
import { cn } from '@/lib/utils';

function Tramo({ r }: { r: LexiconRun }) {
    if (typeof r === 'string') return <>{r}</>;
    const [tipo, texto] = r;
    if (tipo === 'd') return <strong className="font-semibold">{texto}</strong>;
    if (tipo === 'grc') return <span lang="grc">{texto}</span>;
    if (tipo === 'he') return <span dir="rtl" lang="he" className="font-hebrew text-[1.1em]">{texto}</span>;
    if (tipo === 'i') return <em>{texto}</em>;
    if (tipo === 'b') return <span className="font-semibold text-foreground/80">{texto}</span>;
    return <span className="whitespace-nowrap">{texto}</span>;
}

function Parte({ p }: { p: LexiconPart }) {
    return (
        <p className={cn('m-0 leading-relaxed', SANGRIA[Math.min(p.nivel, SANGRIA.length - 1)])}>
            {p.n && <span className="mr-1 font-semibold">{p.n}</span>}
            {p.t.map((r, i) => <Tramo key={i} r={r} />)}
        </p>
    );
}

/**
 * Una entrada de léxico, tal como la imprimió el léxico (en inglés). Plegada
 * muestra el encabezado y el primer sentido; el botón abre el resto ahí mismo.
 */
export function EntradaDeLexico({ entrada }: { entrada: LexiconArticle }) {
    const { t } = useTranslation('languageStructure');
    const [abierta, setAbierta] = React.useState(false);
    const corte = partesDelResumen(entrada.partes);
    const visibles = abierta ? entrada.partes : entrada.partes.slice(0, corte);
    return (
        <div className="flex flex-col gap-1 text-[13px] text-foreground/90" data-testid="entrada-lexico">
            {/* El léxico está en inglés; el botón, en el idioma de la app. */}
            <div lang="en" className="flex flex-col gap-1">{visibles.map((p, i) => <Parte key={i} p={p} />)}</div>
            {corte < entrada.partes.length && (
                <button
                    type="button"
                    onClick={() => setAbierta((v) => !v)}
                    aria-expanded={abierta}
                    className="min-h-8 self-start rounded px-1 text-[12.5px] font-semibold text-primary-text hover:underline"
                >
                    {abierta ? t('wordFicha.lexicon.less') : t('wordFicha.lexicon.full')}
                </button>
            )}
        </div>
    );
}
