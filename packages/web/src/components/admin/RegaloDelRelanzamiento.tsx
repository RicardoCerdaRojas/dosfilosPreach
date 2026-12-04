import { useState } from 'react';
import { Gift, Loader2, Check, AlertTriangle } from 'lucide-react';
import { adminUserService, type CandidataAlRegalo, type ResultadoDelRegalo } from '@dosfilos/application';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useTranslation, i18n } from '@/i18n';

/**
 * El regalo del relanzamiento (fase 5, D5), desde el panel de usuarios.
 *
 * Primero muestra la lista (la función no escribe nada al listar); el admin
 * marca a quiénes y confirma. Cada cuenta recibe 30 días y el anuncio
 * firmado por el fundador, una sola vez. El resultado se ve por cuenta: si el
 * correo de alguna no salió, el mes ya está abierto y hay que escribirle a mano.
 */

const fecha = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language?.startsWith('en') ? 'en-US' : 'es-ES', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));

export function RegaloDelRelanzamiento() {
    const { t } = useTranslation('admin');
    const [abierto, setAbierto] = useState(false);
    const [cargando, setCargando] = useState(false);
    const [enviando, setEnviando] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [candidatas, setCandidatas] = useState<CandidataAlRegalo[]>([]);
    const [yaRecibieron, setYaRecibieron] = useState(0);
    const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
    const [resultados, setResultados] = useState<Map<string, ResultadoDelRegalo> | null>(null);

    const abrir = async () => {
        setAbierto(true);
        setCargando(true);
        setError(null);
        setResultados(null);
        try {
            const r = await adminUserService.listarRegaloDelRelanzamiento();
            setCandidatas(r.candidatas);
            setYaRecibieron(r.yaRecibieron);
            setMarcadas(new Set(r.candidatas.map((c) => c.uid)));
        } catch (e) {
            console.error('[RegaloDelRelanzamiento] lista', e);
            setError(t('users.regaloDialog.listError'));
        } finally {
            setCargando(false);
        }
    };

    const alternar = (uid: string) =>
        setMarcadas((m) => {
            const n = new Set(m);
            if (n.has(uid)) n.delete(uid); else n.add(uid);
            return n;
        });

    const regalar = async () => {
        if (marcadas.size === 0) return;
        setEnviando(true);
        setError(null);
        try {
            const r = await adminUserService.darRegaloDelRelanzamiento([...marcadas]);
            setResultados(new Map(r.map((x) => [x.uid, x])));
        } catch (e) {
            console.error('[RegaloDelRelanzamiento] regalo', e);
            setError(t('users.regaloDialog.sendError'));
        } finally {
            setEnviando(false);
        }
    };

    const textoDelResultado = (r: ResultadoDelRegalo) => {
        if (r.resultado === 'regalado') {
            return t(r.correo === 'enviado' ? 'users.regaloDialog.resultado.regalado' : 'users.regaloDialog.resultado.correoFallo', { fecha: fecha(r.fin) });
        }
        return t(`users.regaloDialog.resultado.${r.resultado}`, { detalle: r.detalle ?? '' });
    };

    const listo = resultados !== null;

    return (
        <>
            <Button variant="outline" onClick={abrir} className="shrink-0">
                <Gift className="h-4 w-4 mr-2" />
                {t('users.regaloDialog.boton')}
            </Button>

            <Dialog open={abierto} onOpenChange={(o) => { if (!enviando) setAbierto(o); }}>
                <DialogContent className="max-w-xl">
                    <DialogHeader>
                        <DialogTitle>{t('users.regaloDialog.title')}</DialogTitle>
                        <DialogDescription>{t('users.regaloDialog.description')}</DialogDescription>
                    </DialogHeader>

                    {cargando ? (
                        <p className="flex items-center gap-2 text-sm text-muted-foreground py-6">
                            <Loader2 className="h-4 w-4 animate-spin" /> {t('users.regaloDialog.loading')}
                        </p>
                    ) : (
                        <div className="space-y-3">
                            {yaRecibieron > 0 && (
                                <p className="text-xs text-muted-foreground">{t('users.regaloDialog.yaRecibieron', { count: yaRecibieron })}</p>
                            )}
                            {candidatas.length === 0 ? (
                                <p className="text-sm text-muted-foreground py-4">{t('users.regaloDialog.empty')}</p>
                            ) : (
                                <>
                                    {!listo && (
                                        <div className="flex justify-end">
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => setMarcadas(marcadas.size === candidatas.length ? new Set() : new Set(candidatas.map((c) => c.uid)))}
                                            >
                                                {marcadas.size === candidatas.length ? t('users.regaloDialog.ninguna') : t('users.regaloDialog.todas')}
                                            </Button>
                                        </div>
                                    )}
                                    <ul className="max-h-80 overflow-y-auto divide-y divide-border rounded-md border border-border">
                                        {candidatas.map((c) => {
                                            const r = resultados?.get(c.uid);
                                            const bien = r?.resultado === 'regalado' && r.correo === 'enviado';
                                            return (
                                                <li key={c.uid} className="flex items-start gap-3 px-3 py-2.5">
                                                    {!listo && (
                                                        <Checkbox
                                                            id={`regalo-${c.uid}`}
                                                            checked={marcadas.has(c.uid)}
                                                            onCheckedChange={() => alternar(c.uid)}
                                                            className="mt-0.5"
                                                            aria-label={c.nombre || c.correo}
                                                        />
                                                    )}
                                                    <label htmlFor={`regalo-${c.uid}`} className="min-w-0 flex-1 cursor-pointer">
                                                        <span className="block text-sm font-medium text-foreground truncate">{c.nombre || c.correo}</span>
                                                        <span className="block text-xs text-muted-foreground truncate">
                                                            {c.correo}
                                                            {c.creada ? ` · ${t('users.regaloDialog.creada', { fecha: fecha(c.creada) })}` : ''}
                                                        </span>
                                                        {r && (
                                                            <span className="mt-1 flex items-center gap-1 text-xs text-foreground">
                                                                {bien
                                                                    ? <Check className="h-3.5 w-3.5 text-success shrink-0" aria-hidden />
                                                                    : <AlertTriangle className="h-3.5 w-3.5 text-warning shrink-0" aria-hidden />}
                                                                {textoDelResultado(r)}
                                                            </span>
                                                        )}
                                                    </label>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </>
                            )}
                            {error && <p className="text-sm text-destructive">{error}</p>}
                        </div>
                    )}

                    <div className="flex justify-end gap-2 pt-2">
                        {listo ? (
                            <Button onClick={() => setAbierto(false)}>{t('users.regaloDialog.close')}</Button>
                        ) : (
                            <>
                                <Button variant="outline" onClick={() => setAbierto(false)} disabled={enviando}>
                                    {t('users.regaloDialog.cancel')}
                                </Button>
                                <Button onClick={regalar} disabled={cargando || enviando || marcadas.size === 0}>
                                    {enviando && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                                    {enviando ? t('users.regaloDialog.sending') : t('users.regaloDialog.confirm', { count: marcadas.size })}
                                </Button>
                            </>
                        )}
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
