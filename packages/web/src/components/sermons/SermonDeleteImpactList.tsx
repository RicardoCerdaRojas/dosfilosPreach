import React from 'react';
import { useTranslation } from 'react-i18next';
import type { SermonDeleteImpact } from '@dosfilos/domain';

/**
 * Lo que se pierde al borrar, dicho en la confirmación (fase 2.6). Si no hay
 * nada en particular, no dibuja nada y queda el aviso general.
 */
export const SermonDeleteImpactList: React.FC<{ impact: SermonDeleteImpact }> = ({ impact }) => {
    const { t } = useTranslation('sermons');
    const lineas: string[] = [];
    if (impact.hasStudy) lineas.push(t('deleteImpact.study'));
    if (impact.isShared) lineas.push(t('deleteImpact.shared'));
    if (impact.inSeries) lineas.push(t('deleteImpact.series'));
    if (impact.timesPreached > 0) lineas.push(t('deleteImpact.preached', { count: impact.timesPreached }));
    if (impact.versions > 0) lineas.push(t('deleteImpact.versions', { count: impact.versions }));
    if (lineas.length === 0) return null;
    return (
        <div className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-foreground" data-testid="sermon-delete-impact">
            <p className="font-medium">{t('deleteImpact.heading')}</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
                {lineas.map((l) => <li key={l}>{l}</li>)}
            </ul>
        </div>
    );
};
