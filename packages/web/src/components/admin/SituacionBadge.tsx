import { vistaDeCuenta, type CuentaParaVista } from '@dosfilos/domain';
import { Badge } from '@/components/ui/badge';
import { useTranslation } from '@/i18n';
import { getPlanLabel } from '@/utils/planLabels';

const TONO_DEL_PLAN: Record<string, string> = {
    basic: 'bg-info-subtle text-info-subtle-foreground border-info/30',
    pro: 'bg-primary/10 text-primary-text border-primary/30',
    team: 'bg-warning-subtle text-warning-subtle-foreground border-warning/30',
    enterprise: 'bg-warning-subtle text-warning-subtle-foreground border-warning/30',
};
const NEUTRO = 'bg-muted text-muted-foreground border-border';

/**
 * La situación de la cuenta en el panel (fase 2): de `vistaDeCuenta`, no del
 * `planId` suelto. La Pro morosa de abril decía «Pro»; ahora dice «Esencial».
 */
export function SituacionBadge({ cuenta }: { cuenta: CuentaParaVista }) {
    const { t } = useTranslation('admin');
    const v = vistaDeCuenta(cuenta, new Date());
    const plan = getPlanLabel(v.planId);
    const etiqueta = t(`users.situacion.${v.estado}`, { plan, count: v.diasRestantes ?? 0 });
    const tono = v.estado === 'esencial' || v.estado === 'prueba-pendiente'
        ? NEUTRO
        : v.estado === 'prueba'
            ? 'bg-success-subtle text-success-subtle-foreground border-success/30'
            : v.estado === 'pago-en-gracia'
                ? 'bg-warning-subtle text-warning-subtle-foreground border-warning/30'
                : TONO_DEL_PLAN[v.planId] ?? NEUTRO;
    return (
        <Badge variant="outline" className={`${tono} font-medium`} data-testid="situacion-badge">
            {etiqueta}
        </Badge>
    );
}
