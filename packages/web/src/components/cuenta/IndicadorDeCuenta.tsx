import { Link } from 'react-router-dom';
import { Clock, MailCheck, Sparkles, AlertTriangle } from 'lucide-react';
import type { VistaDeCuenta } from '@dosfilos/domain';
import { useTranslation } from '@/i18n';
import { getPlanLabel } from '@/utils/planLabels';

/**
 * Lo que la cuenta dice de sí misma en la barra (relanzamiento, fase 2 —
 * docs/FASE_RELANZAMIENTO_2026-12.md §5). Sale de `vistaDeCuenta`, nunca del
 * `planId` suelto: para la Pro morosa de abril la barra decía «Pro» con los
 * límites del esencial.
 */
export interface EtiquetaDeCuenta {
    /** Nombre corto para el chip junto al nombre del pastor. */
    corto: string;
    /** Frase de la fila que avisa; null si no hay nada que avisar. */
    aviso: string | null;
    tono: 'neutro' | 'aviso' | 'invitacion';
}

export function useEtiquetaDeCuenta(vista: VistaDeCuenta | null): EtiquetaDeCuenta | null {
    const { t, i18n } = useTranslation('navigation');
    if (!vista) return null;
    const plan = getPlanLabel(vista.planId);
    const fecha = (d: Date | null) => (d ? d.toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' }) : '');
    switch (vista.estado) {
        case 'prueba':
            return {
                corto: t('cuenta.cortoPrueba'),
                aviso: t('cuenta.prueba', { count: vista.diasRestantes ?? 0 }),
                tono: vista.enAviso ? 'aviso' : 'neutro',
            };
        case 'prueba-pendiente':
            return { corto: t('cuenta.cortoPrueba'), aviso: t('cuenta.pruebaPendiente'), tono: 'neutro' };
        case 'pago-en-prueba':
            return { corto: plan, aviso: t('cuenta.primerCobro', { plan, fecha: fecha(vista.primerCobro) }), tono: 'neutro' };
        case 'pago-en-gracia':
            return { corto: plan, aviso: t('cuenta.revisaTuPago'), tono: 'aviso' };
        case 'cancela-al-fin':
            return { corto: plan, aviso: t('cuenta.hasta', { plan, fecha: fecha(vista.hasta) }), tono: 'neutro' };
        case 'esencial':
            return { corto: t('cuenta.cortoEsencial'), aviso: t('cuenta.esencial'), tono: 'invitacion' };
        default:
            return { corto: plan, aviso: null, tono: 'neutro' };
    }
}

const ICONO = { 'prueba': Clock, 'prueba-pendiente': MailCheck, 'esencial': Sparkles, 'pago-en-gracia': AlertTriangle } as const;

const CLASES: Record<EtiquetaDeCuenta['tono'], string> = {
    neutro: 'text-muted-foreground hover:bg-sidebar-accent',
    aviso: 'bg-warning-subtle text-warning-subtle-foreground hover:opacity-90',
    invitacion: 'bg-primary/10 text-primary-text hover:bg-primary/15',
};

/**
 * La fila discreta sobre el menú del usuario: «Prueba completa · quedan 12
 * días». Al tocarla abre Suscripción. Sin ventanas emergentes.
 */
export function IndicadorDeCuenta({ vista, etiqueta }: { vista: VistaDeCuenta | null; etiqueta: EtiquetaDeCuenta | null }) {
    if (!vista || !etiqueta?.aviso) return null;
    const Icono = ICONO[vista.estado as keyof typeof ICONO] ?? Clock;
    return (
        <Link
            to="/dashboard/subscription"
            className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-data-[collapsible=icon]:hidden ${CLASES[etiqueta.tono]}`}
            data-testid="indicador-de-cuenta"
        >
            <Icono className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="leading-tight">{etiqueta.aviso}</span>
        </Link>
    );
}
