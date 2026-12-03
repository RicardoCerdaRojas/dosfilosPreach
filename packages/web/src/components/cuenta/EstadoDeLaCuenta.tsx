import { Clock, MailCheck, Sparkles, AlertTriangle, CalendarCheck } from 'lucide-react';
import type { VistaDeCuenta } from '@dosfilos/domain';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useTranslation } from '@/i18n';
import { getPlanLabel } from '@/utils/planLabels';

/**
 * La situación de la cuenta arriba de Suscripción (fase 2, §5). Reemplaza el
 * viejo «Estás usando el Plan Gratuito»: dice cuánto queda de prueba y cuándo
 * llega el primer cobro, o qué significa el acceso esencial. Para un plan
 * pagado al día no dice nada: la tarjeta del plan ya lo cuenta.
 */
export function EstadoDeLaCuenta({ vista }: { vista: VistaDeCuenta | null }) {
    const { t, i18n } = useTranslation('subscription');
    if (!vista) return null;
    const fecha = (d: Date | null) => (d ? d.toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' }) : '');
    const plan = getPlanLabel(vista.planId);

    const contenido = (() => {
        switch (vista.estado) {
            case 'prueba':
                return {
                    Icono: Clock,
                    aviso: vista.enAviso,
                    titulo: t('cuenta.prueba.titulo', { count: vista.diasRestantes ?? 0 }),
                    texto: t('cuenta.prueba.texto', { fecha: fecha(vista.hasta) }),
                };
            case 'prueba-pendiente':
                return { Icono: MailCheck, aviso: false, titulo: t('cuenta.pendiente.titulo'), texto: t('cuenta.pendiente.texto') };
            case 'pago-en-prueba':
                return { Icono: CalendarCheck, aviso: false, titulo: t('cuenta.pagoEnPrueba.titulo', { plan }), texto: t('cuenta.pagoEnPrueba.texto', { fecha: fecha(vista.primerCobro) }) };
            case 'pago-en-gracia':
                return { Icono: AlertTriangle, aviso: true, titulo: t('cuenta.gracia.titulo'), texto: t('cuenta.gracia.texto', { count: vista.diasRestantes ?? 0 }) };
            case 'esencial':
                return { Icono: Sparkles, aviso: false, titulo: t('cuenta.esencial.titulo'), texto: t('cuenta.esencial.texto') };
            default:
                return null;
        }
    })();
    if (!contenido) return null;
    const { Icono } = contenido;

    return (
        <Card
            className={`mb-8 ${contenido.aviso ? 'border-warning/40 bg-warning-subtle' : 'border-primary/30 bg-primary/5'}`}
            data-testid="estado-de-la-cuenta"
        >
            <CardHeader>
                <CardTitle className={`flex items-center gap-2 text-lg ${contenido.aviso ? 'text-warning-subtle-foreground' : ''}`}>
                    <Icono className="h-5 w-5 shrink-0" aria-hidden="true" />
                    {contenido.titulo}
                </CardTitle>
                <CardDescription className={`mt-2 ${contenido.aviso ? 'text-warning-subtle-foreground' : ''}`}>{contenido.texto}</CardDescription>
            </CardHeader>
        </Card>
    );
}

/** Qué decir sobre el cobro en cada tarjeta de plan, según la situación. */
export function useAvisoDeCobro(vista: VistaDeCuenta | null): string | null {
    const { t, i18n } = useTranslation('subscription');
    if (vista?.estado !== 'prueba' || !vista.hasta) return null;
    return t('cuenta.cobroTrasLaPrueba', { fecha: vista.hasta.toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' }) });
}
