import { useEffect, useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BellRing, CheckCircle2, Loader2, MailWarning } from 'lucide-react';
import {
    EnlaceDePreferenciasInvalido,
    guardarPreferenciasDeCorreo,
    leerPreferenciasDeCorreo,
    type EstadoDePreferencias,
} from '@dosfilos/infrastructure';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { useTranslation } from '@/i18n';
import { tokenDePreferencias } from '@/lib/tokenDePreferencias';

type Estado =
    | { fase: 'cargando' }
    | { fase: 'invalido' }
    | { fase: 'error-al-leer' }
    | { fase: 'listo'; datos: EstadoDePreferencias; novedades: boolean; guardando: boolean; aviso: 'guardado' | 'error' | null };

/**
 * Preferencias de correo SIN SESIÓN (relanzamiento, fase 3 — defecto 8). Se
 * llega desde el pie de cualquier correo; el token del enlace firma la
 * dirección. Los avisos de la cuenta no se pueden apagar y se dice por qué.
 */
export function PreferenciasDeCorreoPage() {
    const { t } = useTranslation('settings');
    const [params] = useSearchParams();
    // `main.tsx` ya lo sacó de la URL (analítica); la URL queda de respaldo.
    const [token] = useState(() => tokenDePreferencias() ?? params.get('t') ?? '');
    const [estado, setEstado] = useState<Estado>({ fase: 'cargando' });
    const idNovedades = useId();

    useEffect(() => {
        if (!token) {
            setEstado({ fase: 'invalido' });
            return;
        }
        let vigente = true;
        leerPreferenciasDeCorreo(token)
            .then((datos) => { if (vigente) setEstado({ fase: 'listo', datos, novedades: datos.novedades, guardando: false, aviso: null }); })
            .catch((e) => { if (vigente) setEstado({ fase: e instanceof EnlaceDePreferenciasInvalido ? 'invalido' : 'error-al-leer' }); });
        return () => { vigente = false; };
    }, [token]);

    const guardar = async () => {
        if (estado.fase !== 'listo') return;
        setEstado({ ...estado, guardando: true, aviso: null });
        try {
            const datos = await guardarPreferenciasDeCorreo(token, estado.novedades);
            setEstado({ fase: 'listo', datos, novedades: datos.novedades, guardando: false, aviso: 'guardado' });
        } catch {
            setEstado({ ...estado, guardando: false, aviso: 'error' });
        }
    };

    return (
        <main className="flex min-h-svh items-start justify-center bg-background px-4 py-12 sm:items-center">
            <Card className="w-full max-w-lg" data-testid="preferencias-de-correo">
                <CardHeader>
                    <CardTitle className="text-2xl">{t('preferenciasDeCorreo.titulo')}</CardTitle>
                    {estado.fase === 'listo' && <CardDescription>{t('preferenciasDeCorreo.para')}</CardDescription>}
                </CardHeader>
                <CardContent className="space-y-6">
                    {estado.fase === 'cargando' && (
                        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            {t('preferenciasDeCorreo.cargando')}
                        </p>
                    )}

                    {(estado.fase === 'invalido' || estado.fase === 'error-al-leer') && (
                        <div className="flex gap-3" role="alert">
                            <MailWarning className="mt-0.5 h-5 w-5 shrink-0 text-warning-subtle-foreground" aria-hidden="true" />
                            <div className="space-y-1">
                                {estado.fase === 'invalido' ? (
                                    <>
                                        <p className="font-semibold">{t('preferenciasDeCorreo.invalidoTitulo')}</p>
                                        <p className="text-sm text-muted-foreground">{t('preferenciasDeCorreo.invalidoTexto')}</p>
                                    </>
                                ) : (
                                    <p className="text-sm">{t('preferenciasDeCorreo.errorAlLeer')}</p>
                                )}
                            </div>
                        </div>
                    )}

                    {estado.fase === 'listo' && (
                        <>
                            <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
                                <div className="space-y-1">
                                    <label htmlFor={idNovedades} className="font-medium">{t('preferenciasDeCorreo.novedadesTitulo')}</label>
                                    <p className="text-sm text-muted-foreground">{t('preferenciasDeCorreo.novedadesTexto')}</p>
                                </div>
                                <Switch
                                    id={idNovedades}
                                    checked={estado.novedades}
                                    disabled={estado.guardando}
                                    onCheckedChange={(v) => setEstado({ ...estado, novedades: v, aviso: null })}
                                />
                            </div>

                            <div className="flex gap-3 rounded-lg border bg-card p-4">
                                <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                <div className="space-y-1">
                                    <p className="text-sm font-medium">{t('preferenciasDeCorreo.avisosTitulo')}</p>
                                    <p className="text-sm text-muted-foreground">{t('preferenciasDeCorreo.avisosTexto')}</p>
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                                <Button onClick={guardar} disabled={estado.guardando || estado.novedades === estado.datos.novedades}>
                                    {estado.guardando ? t('preferenciasDeCorreo.guardando') : t('preferenciasDeCorreo.guardar')}
                                </Button>
                                <p className="text-sm" role="status" aria-live="polite">
                                    {estado.aviso === 'guardado' && (
                                        <span className="inline-flex items-center gap-1.5 text-success-subtle-foreground">
                                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                                            {t('preferenciasDeCorreo.guardado')}
                                        </span>
                                    )}
                                    {estado.aviso === 'error' && <span className="text-warning-subtle-foreground">{t('preferenciasDeCorreo.error')}</span>}
                                </p>
                            </div>
                        </>
                    )}

                    <Link to="/" className="inline-block text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
                        {t('preferenciasDeCorreo.irAPreach')}
                    </Link>
                </CardContent>
            </Card>
        </main>
    );
}
