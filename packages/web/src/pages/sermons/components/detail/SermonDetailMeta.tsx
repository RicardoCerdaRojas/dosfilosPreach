import React, { useMemo } from 'react';
import { isHiddenFromSermonList, sermonGaps, type SermonEntity } from '@dosfilos/domain';
import { SermonScheduleControl } from '@/components/sermons/SermonScheduleControl';
import { SermonGapsNote } from '@/components/sermons/SermonGapsNote';
import { SermonVersionsPopover } from '@/components/sermons/SermonVersionsPopover';
import { groupSermonVersions } from '../../utils/groupSermonVersions';

interface Props {
    sermon: SermonEntity;
    /** El resumen de la lista (para encontrar las versiones). */
    list: readonly SermonEntity[];
    onChanged: () => void;
}

/**
 * La franja de arriba del sermón en el detalle (fase 3): la fecha de
 * predicación (editable aquí mismo), las versiones y lo que falta. Antes el
 * detalle no mostraba las versiones: el fundador no encontró las que dejó la
 * unificación de la fase 2 (2026-11-30).
 */
export const SermonDetailMeta: React.FC<Props> = ({ sermon, list, onChanged }) => {
    const grupo = useMemo(() => {
        const visibles = list.filter((s) => !isHiddenFromSermonList(s) || s.id === sermon.id);
        return groupSermonVersions(visibles).find((g) => g.root.id === sermon.id || g.versions.some((v) => v.id === sermon.id)) ?? null;
    }, [list, sermon.id]);
    const gaps = sermonGaps(sermon, new Date());

    return (
        <div className="flex flex-wrap items-center gap-2" data-testid="sermon-detail-meta">
            <SermonScheduleControl sermonId={sermon.id} scheduledDate={sermon.scheduledDate} onSaved={onChanged} />
            {grupo && <SermonVersionsPopover root={grupo.root} versions={grupo.versions} currentId={sermon.id} />}
            <SermonGapsNote gaps={gaps} />
        </div>
    );
};
