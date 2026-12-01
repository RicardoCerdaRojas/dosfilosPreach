import React, { useId, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { SermonSeriesEntity } from '@dosfilos/domain';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/use-mobile';
import { useTranslation } from '@/i18n';
import { cn } from '@/lib/utils';
import type { Faceta, FacetCount, SermonsStatusFilter } from '../../hooks/useSermonsListView';

export interface FilterPanelState {
    status: SermonsStatusFilter;
    setStatus: (v: SermonsStatusFilter) => void;
    plan: string;
    setPlan: (v: string) => void;
    book: string;
    setBook: (v: string) => void;
    year: string;
    setYear: (v: string) => void;
    tags: readonly string[];
    toggleTag: (v: string) => void;
    preached: 'all' | 'yes' | 'no';
    setPreached: (v: 'all' | 'yes' | 'no') => void;
}

export interface FilterPanelOptions {
    books: { id: string; name: string; nameEn?: string; testament: 'OT' | 'NT' }[];
    years: number[];
    tags: string[];
}

interface Props {
    state: FilterPanelState;
    options: FilterPanelOptions;
    series: readonly SermonSeriesEntity[];
    /** Cuántos sermones da cada opción con los otros filtros puestos. Solo en Sermones. */
    counts?: Record<Faceta, FacetCount> | undefined;
    /** En «Estudios en curso» solo se filtra por plan. */
    onlyPlan: boolean;
    activeCount: number;
    resultCount: number;
    onClear: () => void;
}

/** Una opción del panel: botón con `aria-pressed` y, si hay, su conteo. */
function Opcion({ pressed, onClick, label, count, wide = false, alwaysOn = false, testId }: {
    pressed: boolean;
    /** «Todos»: siempre se puede elegir, para volver atrás aunque dé 0. */
    alwaysOn?: boolean;
    onClick: () => void;
    label: string;
    count?: number | undefined;
    wide?: boolean;
    testId?: string;
}) {
    const { t } = useTranslation('sermons');
    // Una opción que hoy no da nada no se ofrece (salvo si ya está puesta: así se puede quitar).
    const vacia = count === 0 && !pressed && !alwaysOn;
    return (
        <button
            type="button"
            aria-pressed={pressed}
            disabled={vacia}
            onClick={onClick}
            data-testid={testId}
            // Un nombre de serie largo se corta: completo al pasar el mouse.
            title={wide ? label : undefined}
            className={cn(
                'inline-flex min-h-8 items-center gap-2 border text-[13px] transition-colors [@media(pointer:coarse)]:min-h-10',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
                'disabled:cursor-not-allowed disabled:opacity-50',
                wide ? 'w-full justify-between rounded-md px-3 py-1.5 text-left' : 'rounded-full px-3',
                pressed
                    ? 'border-primary-solid bg-primary-solid font-semibold text-primary-foreground'
                    // Al pasar el mouse cambia solo el borde: el conteo gris sigue en AA sobre el fondo.
                    : 'border-input bg-background text-foreground enabled:hover:border-primary-text',
            )}
        >
            <span className={cn(wide && 'min-w-0 truncate')}>{label}</span>
            {count !== undefined && (
                <>
                    <span aria-hidden className={cn('shrink-0 text-xs tabular-nums', !pressed && 'text-muted-foreground')}>{count}</span>
                    <span className="sr-only">({t('list.count', { count })})</span>
                </>
            )}
        </button>
    );
}

function Seccion({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
    const id = useId();
    return (
        <section role="group" aria-labelledby={id} className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
                <h3 id={id} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
                {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
            </div>
            {children}
        </section>
    );
}

/**
 * El panel de filtros de la lista (fase 6, después de la prueba del
 * fundador): reemplaza las listas sueltas de estado, plan y archivo. El
 * libro se elige como en el índice de una Biblia (AT y NT, en orden, solo
 * los libros que el pastor predicó o escribió); cada opción dice cuántos
 * sermones da con los otros filtros puestos. En el teléfono sube desde abajo.
 */
export const SermonsFilterPanel: React.FC<Props> = ({ state, options, series, counts, onlyPlan, activeCount, resultCount, onClear }) => {
    const { t, i18n } = useTranslation('sermons');
    const [abierto, setAbierto] = useState(false);
    const movil = useIsMobile();
    const enIngles = i18n.language?.split('-')[0] === 'en';
    const n = (f: Faceta, v: string) => (!counts ? undefined : v === 'all' ? counts[f].all : counts[f].by.get(v) ?? 0);
    const tituloId = useId();
    const nombre = (b: FilterPanelOptions['books'][number]) => (enIngles && b.nameEn ? b.nameEn : b.name);
    const testamentos = (['OT', 'NT'] as const)
        .map((tm) => ({ tm, libros: options.books.filter((b) => b.testament === tm) }))
        .filter((g) => g.libros.length > 0);

    const cuerpo = (
        <div className="space-y-5">
            {!onlyPlan && (
                <>
                    <Seccion title={t('filtersPanel.status')}>
                        <div className="flex flex-wrap gap-1.5">
                            {([['all', 'statusOptions.all'], ['draft', 'statusOptions.drafts'], ['published', 'statusOptions.published'], ['archived', 'statusOptions.archived']] as const).map(([v, k]) => (
                                <Opcion key={v} pressed={state.status === v} onClick={() => state.setStatus(v)} label={t(k)} count={n('status', v)} alwaysOn={v === 'all'} testId={`filter-status-${v}`} />
                            ))}
                        </div>
                    </Seccion>
                    <Seccion title={t('filtersPanel.preached')}>
                        <div className="flex flex-wrap gap-1.5">
                            {([['all', 'archive.preachedAll'], ['yes', 'archive.preachedYes'], ['no', 'archive.preachedNo']] as const).map(([v, k]) => (
                                <Opcion key={v} pressed={state.preached === v} onClick={() => state.setPreached(v)} label={t(k)} count={n('preached', v)} alwaysOn={v === 'all'} testId={`filter-preached-${v}`} />
                            ))}
                        </div>
                    </Seccion>
                    {testamentos.length > 0 && (
                        <Seccion title={t('filtersPanel.book')}>
                            <div className="grid gap-3 sm:grid-cols-2">
                                {testamentos.map(({ tm, libros }) => (
                                    <div key={tm} className="space-y-1.5">
                                        <p className="font-bible text-sm font-semibold text-primary-text">{t(tm === 'OT' ? 'filtersPanel.oldTestament' : 'filtersPanel.newTestament')}</p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {libros.map((b) => (
                                                <Opcion
                                                    key={b.id}
                                                    pressed={state.book === b.id}
                                                    onClick={() => state.setBook(state.book === b.id ? 'all' : b.id)}
                                                    label={nombre(b)}
                                                    count={n('book', b.id)}
                                                    testId={`filter-book-${b.id}`}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </Seccion>
                    )}
                    {options.years.length > 0 && (
                        <Seccion title={t('filtersPanel.year')}>
                            <div className="flex flex-wrap gap-1.5">
                                {options.years.map((y) => (
                                    <Opcion key={y} pressed={state.year === String(y)} onClick={() => state.setYear(state.year === String(y) ? 'all' : String(y))} label={String(y)} count={n('year', String(y))} testId={`filter-year-${y}`} />
                                ))}
                            </div>
                        </Seccion>
                    )}
                    {options.tags.length > 0 && (
                        <Seccion title={t('filtersPanel.tags')} hint={t('filtersPanel.tagsHint')}>
                            <div className="flex flex-wrap gap-1.5">
                                {options.tags.map((tg) => (
                                    <Opcion key={tg} pressed={state.tags.includes(tg)} onClick={() => state.toggleTag(tg)} label={tg} count={n('tags', tg)} testId={`filter-tag-${tg}`} />
                                ))}
                            </div>
                        </Seccion>
                    )}
                </>
            )}
            <Seccion title={t('filtersPanel.plan')}>
                <div className="space-y-1">
                    <Opcion wide pressed={state.plan === 'all'} onClick={() => state.setPlan('all')} label={t('filtersPanel.anyPlan')} count={n('plan', 'all')} alwaysOn testId="filter-plan-all" />
                    <Opcion wide pressed={state.plan === 'none'} onClick={() => state.setPlan('none')} label={t('filtersPanel.noPlan')} count={n('plan', 'none')} testId="filter-plan-none" />
                    {series.map((s) => (
                        <Opcion key={s.id} wide pressed={state.plan === s.id} onClick={() => state.setPlan(state.plan === s.id ? 'all' : s.id)} label={s.title} count={n('plan', s.id)} testId={`filter-plan-${s.id}`} />
                    ))}
                </div>
            </Seccion>
        </div>
    );

    const encabezado = (
        <div className="flex items-center justify-between gap-2">
            <span id={tituloId} className="font-semibold text-foreground">{t('filtersPanel.title')}</span>
            {activeCount > 0 && (
                <Button variant="ghost" size="sm" onClick={onClear} data-testid="filter-panel-clear">
                    {t('filtersPanel.clear')}
                </Button>
            )}
        </div>
    );
    const pie = (
        <Button className="w-full" onClick={() => setAbierto(false)} data-testid="filter-panel-show">
            {t('filtersPanel.show', { count: resultCount })}
        </Button>
    );

    const boton = (
        <Button variant="outline" className="gap-2" data-testid="sermons-filters">
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
            {t('filtersPanel.title')}
            {activeCount > 0 && (
                <>
                    <span className="rounded-full bg-primary-solid px-1.5 text-xs font-semibold text-primary-foreground" aria-hidden>{activeCount}</span>
                    <span className="sr-only">{t('archive.active', { count: activeCount })}</span>
                </>
            )}
        </Button>
    );

    if (movil) {
        // Con su disparador: al cerrar, el foco vuelve al botón (revisión).
        return (
            <Sheet open={abierto} onOpenChange={setAbierto}>
                <SheetTrigger asChild>{boton}</SheetTrigger>
                <SheetContent side="bottom" className="flex max-h-[85vh] flex-col gap-3 rounded-t-xl p-4">
                    <SheetTitle className="sr-only">{t('filtersPanel.title')}</SheetTitle>
                    <SheetDescription className="sr-only">{t('filtersPanel.description')}</SheetDescription>
                    <div className="pr-8">{encabezado}</div>
                    <div className="min-h-0 flex-1 overflow-y-auto">{cuerpo}</div>
                    {pie}
                </SheetContent>
            </Sheet>
        );
    }

    return (
        <Popover open={abierto} onOpenChange={setAbierto}>
            <PopoverTrigger asChild>{boton}</PopoverTrigger>
            <PopoverContent
                aria-labelledby={tituloId}
                align="start"
                collisionPadding={12}
                // El alto que queda en la pantalla (Radix lo mide): «Ver N» siempre a la vista.
                className="flex max-h-[min(var(--radix-popover-content-available-height),40rem)] w-[min(calc(100vw-2rem),40rem)] flex-col gap-3 p-4"
                data-testid="filter-panel"
            >
                {encabezado}
                <div className="min-h-0 flex-1 overflow-y-auto pr-1">{cuerpo}</div>
                {pie}
            </PopoverContent>
        </Popover>
    );
};
