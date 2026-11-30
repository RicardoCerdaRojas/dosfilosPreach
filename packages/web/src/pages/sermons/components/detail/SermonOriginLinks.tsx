import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { SermonEntity } from '@dosfilos/domain';

type Origen = { key: string; to: string; label: string };

/** De dónde viene el sermón: cada origen que tiene, con su enlace. */
export function sermonOrigins(sermon: Pick<SermonEntity, 'id' | 'wizardProgress' | 'sourcePaperId' | 'sourceFacultySessionId' | 'sourceSermonId'>): Omit<Origen, 'label'>[] {
    const out: Omit<Origen, 'label'>[] = [];
    if (sermon.wizardProgress) out.push({ key: 'study', to: `/dashboard/sermons/generate?id=${sermon.id}` });
    if (sermon.sourcePaperId) out.push({ key: 'paper', to: `/dashboard/exegesis/${sermon.sourcePaperId}` });
    if (sermon.sourceFacultySessionId) out.push({ key: 'faculty', to: `/dashboard/faculty/${sermon.sourceFacultySessionId}` });
    if (sermon.sourceSermonId) out.push({ key: 'draft', to: `/dashboard/sermons/${sermon.sourceSermonId}` });
    return out;
}

/**
 * «De dónde viene: Ver estudio · Ver trabajo exegético» (fase 4.5). Al quitar
 * la pestaña «Estudios terminados» (D3, fase 3) el estudio de un sermón
 * publicado quedó sin entrada desde la lista: vuelve a estar aquí, junto al
 * sermón que salió de él.
 */
export const SermonOriginLinks: React.FC<{ sermon: SermonEntity }> = ({ sermon }) => {
    const { t } = useTranslation('sermonDetail');
    const origenes = sermonOrigins(sermon);
    if (origenes.length === 0) return null;
    return (
        <nav aria-label={t('origin.label')} className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm" data-testid="sermon-origin-links">
            <span className="mr-1 text-muted-foreground">{t('origin.label')}:</span>
            {origenes.map((o, i) => (
                <React.Fragment key={o.key}>
                    {i > 0 && <span className="text-muted-foreground" aria-hidden>·</span>}
                    <Link
                        to={o.to}
                        className="rounded-sm font-medium text-primary-text underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        data-testid={`sermon-origin-${o.key}`}
                    >
                        {t(`origin.${o.key}`)}
                    </Link>
                </React.Fragment>
            ))}
        </nav>
    );
};
