import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, Pencil, Presentation } from 'lucide-react';
import type { SermonStatus } from '@dosfilos/domain';
import { Button } from '@/components/ui/button';
import { SermonActionsMenu } from '@/components/sermons/SermonActionsMenu';
import { useSermonStatusAction } from '@/hooks/use-sermons';
import { useTranslation } from '@/i18n';

interface SermonRowActionsProps {
    sermon: { id: string; title: string; status: SermonStatus; isShared?: boolean | undefined };
    onDelete: () => void;
    /** Optional: when omitted, the link-to-project item is hidden. */
    onLink?: () => void;
    /** Optional: when omitted, the "new version" item is hidden. */
    onCreateVersion?: () => void;
    /** Hover-to-primary tint matches the grid card actions. Defaults to false (table). */
    hoverPrimary?: boolean;
}

/**
 * Las acciones de un sermón en la tarjeta y en la fila: ver, editar y predicar
 * a mano, y el MISMO menú que el detalle (fase 2.4). Publicar y compartir
 * abren el detalle con la acción pedida: publicar pasa por las revisiones, que
 * necesitan el sermón entero (la lista solo tiene el resumen).
 */
export const SermonRowActions: React.FC<SermonRowActionsProps> = ({
    sermon,
    onDelete,
    onLink,
    onCreateVersion,
    hoverPrimary = false,
}) => {
    const { t } = useTranslation('sermons');
    const navigate = useNavigate();
    const { run, loading } = useSermonStatusAction();
    const hoverClass = hoverPrimary ? 'hover:text-primary' : '';
    const estado = (a: 'unpublish' | 'archive' | 'unarchive') => () => void run(sermon.id, a).catch(() => undefined);

    return (
        <div className="flex items-center gap-1">
            <Button
                variant="ghost"
                size="sm"
                className={`h-8 w-8 p-0 ${hoverClass}`}
                onClick={() => navigate(`/dashboard/sermons/${sermon.id}`)}
                title={t('actions.view')}
                aria-label={t('actions.view')}
            >
                <Eye className="h-4 w-4" />
            </Button>
            <Button
                variant="ghost"
                size="sm"
                className={`h-8 w-8 p-0 ${hoverClass}`}
                onClick={() => navigate(`/dashboard/sermons/${sermon.id}/edit`)}
                title={t('actions.edit')}
                aria-label={t('actions.edit')}
            >
                <Pencil className="h-4 w-4" />
            </Button>
            <Button
                variant="ghost"
                size="sm"
                className={`h-8 w-8 p-0 ${hoverClass}`}
                onClick={() => navigate(`/dashboard/sermons/${sermon.id}/preach`)}
                title={t('actions.preachMode')}
                aria-label={t('actions.preachMode')}
            >
                <Presentation className="h-4 w-4" />
            </Button>
            <SermonActionsMenu
                sermon={sermon}
                busy={loading}
                handlers={{
                    publish: () => navigate(`/dashboard/sermons/${sermon.id}?publicar=1`),
                    unpublish: estado('unpublish'),
                    archive: estado('archive'),
                    unarchive: estado('unarchive'),
                    ...(onCreateVersion ? { newVersion: onCreateVersion } : {}),
                    ...(onLink ? { linkProject: onLink } : {}),
                    share: () => navigate(`/dashboard/sermons/${sermon.id}?compartir=1`),
                    delete: onDelete,
                }}
            />
        </div>
    );
};
