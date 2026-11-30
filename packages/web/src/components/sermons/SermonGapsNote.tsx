import React from 'react';
import { useTranslation } from 'react-i18next';
import type { SermonGap } from '@dosfilos/domain';
import { cn } from '@/lib/utils';

/**
 * «Falta: pasaje · fecha» — lo que le falta a un sermón para el domingo
 * (fase 3.4). Sobrio: una línea de texto, sin íconos de alarma. Las reglas
 * (qué se pide y a quién) están en `sermonGaps` del dominio.
 */
export const SermonGapsNote: React.FC<{ gaps: readonly SermonGap[]; className?: string }> = ({ gaps, className }) => {
    const { t } = useTranslation('sermons');
    if (gaps.length === 0) return null;
    return (
        <p className={cn('flex items-center gap-1.5 text-xs text-warning-subtle-foreground', className)} data-testid="sermon-gaps">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" aria-hidden />
            <span>
                <span className="font-medium">{t('gaps.label')}:</span> {gaps.map((g) => t(`gaps.${g}`)).join(' · ')}
            </span>
        </p>
    );
};
