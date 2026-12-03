import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Pause } from 'lucide-react';
import { claveDeLlegadaAlEsencial } from '@dosfilos/domain';
import { avisosDeCuentaService } from '@dosfilos/application';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n';
import { useSubscription } from '@/hooks/useSubscription';
import { usePlans } from '@/hooks/usePlans';
import { useImpersonation } from '@/hooks/useImpersonation';

const SIGUE = ['sermones', 'biblia', 'biblioteca', 'analizador'] as const;
const PAUSA = ['estudios', 'libros', 'proyectos', 'consultas'] as const;

/**
 * La pantalla del día que vence (fase 2, §5): una sola vez por cada llegada al
 * acceso esencial, en cualquier dispositivo. Dice qué sigue intacto, qué se
 * pausa y cuánto cuesta cada plan. Sin trucos: «Seguir con acceso esencial»
 * está al mismo nivel que «Elegir plan».
 */
export function BienvenidaAlEsencial() {
    const { t } = useTranslation('navigation');
    const navigate = useNavigate();
    const { perfil, vista } = useSubscription();
    const { plans } = usePlans();
    const { isImpersonating } = useImpersonation();
    const [abierta, setAbierta] = useState(false);

    // Un super admin que entra como el pastor no ve ni marca su bienvenida:
    // marcarla le quitaría al pastor su pantalla del día que vence.
    const clave = perfil && vista?.estado === 'esencial' && !isImpersonating ? claveDeLlegadaAlEsencial(perfil, new Date()) : null;
    const porPrueba = clave?.startsWith('prueba:') ?? false;

    useEffect(() => {
        if (!perfil?.id || !clave) {
            setAbierta(false);
            return;
        }
        let vigente = true;
        avisosDeCuentaService
            .bienvenidaEsencialVista(perfil.id)
            .then((vista) => { if (vigente && vista !== clave) setAbierta(true); })
            .catch(() => undefined); // Sin lectura no se insiste: la franja sigue invitando.
        return () => { vigente = false; };
    }, [perfil?.id, clave]);

    const cerrar = (destino?: string) => {
        setAbierta(false);
        if (perfil?.id && clave) void avisosDeCuentaService.marcarBienvenidaEsencial(perfil.id, clave).catch(() => undefined);
        if (destino) navigate(destino);
    };

    const pagados = plans.filter((p) => p.pricing?.monthly > 0).sort((a, b) => a.pricing.monthly - b.pricing.monthly);

    return (
        <Dialog open={abierta} onOpenChange={(o) => { if (!o) cerrar(); }}>
            <DialogContent className="max-w-lg" data-testid="bienvenida-esencial">
                <DialogHeader>
                    <DialogTitle>{t(porPrueba ? 'bienvenidaEsencial.tituloPrueba' : 'bienvenidaEsencial.titulo')}</DialogTitle>
                    <DialogDescription>{t('bienvenidaEsencial.intro')}</DialogDescription>
                </DialogHeader>

                <div className="grid gap-4 sm:grid-cols-2">
                    <section>
                        <h3 className="mb-2 text-sm font-semibold">{t('bienvenidaEsencial.sigueTitulo')}</h3>
                        <ul className="space-y-1.5 text-sm">
                            {SIGUE.map((k) => (
                                <li key={k} className="flex gap-2">
                                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                                    <span>{t(`bienvenidaEsencial.sigue.${k}`)}</span>
                                </li>
                            ))}
                        </ul>
                    </section>
                    <section>
                        <h3 className="mb-2 text-sm font-semibold">{t('bienvenidaEsencial.pausaTitulo')}</h3>
                        <ul className="space-y-1.5 text-sm text-muted-foreground">
                            {PAUSA.map((k) => (
                                <li key={k} className="flex gap-2">
                                    <Pause className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                                    <span>{t(`bienvenidaEsencial.pausa.${k}`)}</span>
                                </li>
                            ))}
                        </ul>
                    </section>
                </div>

                {pagados.length > 0 && (
                    <p className="rounded-md bg-muted px-3 py-2 text-sm">
                        {pagados.map((p) => `${p.localizedName} US$${p.pricing.monthly}`).join(' · ')}
                        <span className="text-muted-foreground"> {t('bienvenidaEsencial.alMes')}</span>
                    </p>
                )}

                <DialogFooter className="gap-2 sm:gap-2">
                    <Button variant="outline" onClick={() => cerrar()}>{t('bienvenidaEsencial.seguir')}</Button>
                    <Button onClick={() => cerrar('/dashboard/subscription')}>{t('bienvenidaEsencial.elegirPlan')}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
