import { useState } from 'react';
import { Filter, Loader2, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n';
import { useEmbudo, type SemanaDelEmbudo } from '@/hooks/admin/useEmbudo';

const RANGOS = [4, 8, 12, 26] as const;

/** «n (x %)» respecto de las altas de la cohorte. */
function ConPorcentaje({ n, de }: { n: number; de: number }) {
    return (
        <span className="tabular-nums">
            {n}
            {de > 0 && <span className="ml-1 text-xs text-muted-foreground">({Math.round((n / de) * 100)} %)</span>}
        </span>
    );
}

function sumar(semanas: readonly SemanaDelEmbudo[]): SemanaDelEmbudo {
    return semanas.reduce<SemanaDelEmbudo>((t, s) => ({
        inicio: '', visitas: t.visitas + s.visitas, registrosIniciados: t.registrosIniciados + s.registrosIniciados,
        altas: t.altas + s.altas, conPrueba: t.conPrueba + s.conPrueba, activadas: t.activadas + s.activadas,
        activacion: {
            sermon: t.activacion.sermon + s.activacion.sermon,
            estudio: t.activacion.estudio + s.activacion.estudio,
            consulta: t.activacion.consulta + s.activacion.consulta,
        },
        pagaron: t.pagaron + s.pagaron,
    }), { inicio: '', visitas: 0, registrosIniciados: 0, altas: 0, conPrueba: 0, activadas: 0, activacion: { sermon: 0, estudio: 0, consulta: 0 }, pagaron: 0 });
}

function Fila({ s, etiqueta, fuerte = false }: { s: SemanaDelEmbudo; etiqueta: string; fuerte?: boolean }) {
    const { t } = useTranslation('admin');
    return (
        <tr className={fuerte ? 'border-t-2 border-border font-semibold' : 'border-t border-border'}>
            <th scope="row" className="py-2 pr-4 text-left font-medium tabular-nums">{etiqueta}</th>
            <td className="py-2 pr-4 tabular-nums">{s.visitas}</td>
            <td className="py-2 pr-4 tabular-nums">{s.registrosIniciados}</td>
            <td className="py-2 pr-4 tabular-nums">{s.altas}</td>
            <td className="py-2 pr-4"><ConPorcentaje n={s.conPrueba} de={s.altas} /></td>
            <td className="py-2 pr-4">
                <ConPorcentaje n={s.activadas} de={s.altas} />
                {s.activadas > 0 && (
                    <span className="block text-xs text-muted-foreground">
                        {t('embudo.desglose', { sermon: s.activacion.sermon, estudio: s.activacion.estudio, consulta: s.activacion.consulta })}
                    </span>
                )}
            </td>
            <td className="py-2"><ConPorcentaje n={s.pagaron} de={s.altas} /></td>
        </tr>
    );
}

/**
 * Embudo del relanzamiento (fase 4): cohortes semanales de visita → registro →
 * alta → prueba → activación → pago. Lo calcula el servidor desde los datos
 * (`embudoDelRelanzamiento`); esta página solo lo muestra.
 */
export function EmbudoDashboard() {
    const { t, i18n } = useTranslation('admin');
    const [semanas, setSemanas] = useState<number>(12);
    const { data, isLoading, error, refetch, isFetching } = useEmbudo(semanas);
    const formato = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' });
    const etiquetaDe = (inicio: string) => formato.format(new Date(`${inicio}T12:00:00Z`));

    return (
        <div className="p-6 space-y-6 max-w-5xl">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-xl font-semibold flex items-center gap-2">
                        <Filter className="h-5 w-5 text-primary" aria-hidden />
                        {t('embudo.titulo')}
                    </h1>
                    <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t('embudo.subtitulo')}</p>
                </div>
                <div className="flex items-center gap-2">
                    <label htmlFor="embudo-semanas" className="text-sm text-muted-foreground">{t('embudo.semanas')}</label>
                    <select
                        id="embudo-semanas"
                        value={semanas}
                        onChange={(e) => setSemanas(Number(e.target.value))}
                        className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                    >
                        {RANGOS.map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                    <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} aria-label={t('embudo.actualizar')} title={t('embudo.actualizar')}>
                        <RefreshCw className={isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} aria-hidden />
                    </Button>
                </div>
            </div>

            {isLoading && <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label={t('embudo.cargando')} /></div>}
            {error && <Card className="p-4 border-destructive text-sm text-destructive">{t('embudo.error')}</Card>}

            {data && (
                <>
                    <Card className="overflow-x-auto p-4">
                        <table className="w-full min-w-[640px] text-sm">
                            <caption className="sr-only">{t('embudo.titulo')}</caption>
                            <thead>
                                <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                                    <th scope="col" className="pb-2 pr-4 font-medium">{t('embudo.col.semana')}</th>
                                    <th scope="col" className="pb-2 pr-4 font-medium">{t('embudo.col.visitas')}</th>
                                    <th scope="col" className="pb-2 pr-4 font-medium">{t('embudo.col.registro')}</th>
                                    <th scope="col" className="pb-2 pr-4 font-medium">{t('embudo.col.altas')}</th>
                                    <th scope="col" className="pb-2 pr-4 font-medium">{t('embudo.col.prueba')}</th>
                                    <th scope="col" className="pb-2 pr-4 font-medium">{t('embudo.col.activadas')}</th>
                                    <th scope="col" className="pb-2 font-medium">{t('embudo.col.pagaron')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {[...data.semanas].reverse().map((s) => <Fila key={s.inicio} s={s} etiqueta={etiquetaDe(s.inicio)} />)}
                                <Fila s={sumar(data.semanas)} etiqueta={t('embudo.total')} fuerte />
                            </tbody>
                        </table>
                    </Card>
                    {data.regalo && data.regalo.recibieron > 0 && (
                        <Card className="p-4">
                            <h2 className="text-sm font-semibold">{t('embudo.regalo.titulo')}</h2>
                            <p className="mt-1 text-xs text-muted-foreground">{t('embudo.regalo.nota')}</p>
                            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                                {(['recibieron', 'volvieron', 'activaron', 'pagaron'] as const).map((k) => (
                                    <div key={k}>
                                        <dt className="text-xs text-muted-foreground">{t(`embudo.regalo.${k}`)}</dt>
                                        <dd className="text-lg font-semibold tabular-nums">{data.regalo[k]}</dd>
                                    </div>
                                ))}
                            </dl>
                        </Card>
                    )}
                    <Card className="p-4 space-y-1 text-xs text-muted-foreground">
                        <p>{t('embudo.notaActivacion')}</p>
                        <p>{t('embudo.notaPago')}</p>
                        <p>{t('embudo.notaVisitas')}</p>
                        {data.sinFecha > 0 && <p>{t('embudo.sinFecha', { count: data.sinFecha })}</p>}
                        <p>{t('embudo.generado', { fecha: new Date(data.generado).toLocaleString(i18n.language) })}</p>
                    </Card>
                </>
            )}
        </div>
    );
}
