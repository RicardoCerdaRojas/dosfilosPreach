import React from 'react';
import { sermonGaps, type SermonEntity } from '@dosfilos/domain';
import { SermonScheduleControl } from '@/components/sermons/SermonScheduleControl';
import { SermonGapsNote } from '@/components/sermons/SermonGapsNote';
import { SermonVersionsPopover } from '@/components/sermons/SermonVersionsPopover';
import { SermonOriginLinks } from './SermonOriginLinks';

interface Props {
    sermon: SermonEntity;
    /** La familia de versiones (consulta propia, fase 4); null mientras no llega o si falló. */
    family: { root: SermonEntity; versions: readonly SermonEntity[] } | null;
}

/**
 * La franja de arriba del sermón en el detalle: la fecha de predicación
 * (editable aquí mismo), las versiones, lo que falta (fase 3) y de dónde viene
 * (fase 4.5). Las versiones salen de su propia consulta: antes se leía la
 * lista entera de sermones para encontrarlas.
 */
export const SermonDetailMeta: React.FC<Props> = ({ sermon, family }) => {
    const gaps = sermonGaps(sermon, new Date());
    return (
        <div className="space-y-2" data-testid="sermon-detail-meta">
            <div className="flex flex-wrap items-center gap-2">
                <SermonScheduleControl sermonId={sermon.id} scheduledDate={sermon.scheduledDate} />
                {family && <SermonVersionsPopover root={family.root} versions={family.versions} currentId={sermon.id} />}
                <SermonGapsNote gaps={gaps} />
            </div>
            <SermonOriginLinks sermon={sermon} />
        </div>
    );
};
