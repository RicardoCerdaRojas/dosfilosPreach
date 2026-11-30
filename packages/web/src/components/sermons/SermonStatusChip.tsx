import React from 'react';
import { cn } from '@/lib/utils';
import { useTranslation } from 'react-i18next';

interface SermonStatusChipProps {
    status: string;
    className?: string;
}

/**
 * El chip de estado del sermón: UNO solo para la lista, el detalle, el editor
 * y la vista previa (fase 2.5). Antes había tres: la lista usaba ámbar sobre
 * ámbar claro (no llega a AA), el detalle el color de marca para «Publicado»
 * y el editor un punto suelto. Usa los tonos «subtle» de la marca, que pasan
 * AA en claro y oscuro; el punto acompaña al texto, no lo reemplaza.
 * `working` (borrador del asistente) se muestra como borrador.
 */
const ESTILO: Record<string, { dot: string; chip: string }> = {
    draft: { chip: 'bg-warning-subtle text-warning-subtle-foreground border-warning/40', dot: 'bg-warning' },
    published: { chip: 'bg-success-subtle text-success-subtle-foreground border-success/40', dot: 'bg-success' },
    archived: { chip: 'bg-muted text-muted-foreground border-border', dot: 'bg-muted-foreground' },
};

export const SermonStatusChip: React.FC<SermonStatusChipProps> = ({ status, className }) => {
    const { t } = useTranslation('sermons');
    const clave = status === 'published' || status === 'archived' ? status : 'draft';
    const e = ESTILO[clave]!;
    return (
        <span
            data-testid="sermon-status-chip"
            data-status={clave}
            className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap', e.chip, className)}
        >
            <span className={cn('h-1.5 w-1.5 rounded-full', e.dot)} aria-hidden />
            {t(`statusLabels.${clave}`)}
        </span>
    );
};
