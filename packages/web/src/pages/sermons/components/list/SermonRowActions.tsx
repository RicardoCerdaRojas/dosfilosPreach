import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Presentation } from 'lucide-react';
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
    /** Optional: when omitted, the "associate to a plan pericope" item is hidden. */
    onLinkPlan?: () => void;
    /** Optional: when omitted, the "new version" item is hidden. */
    onCreateVersion?: () => void;
}

/** 36 px con mouse; 44 px en pantallas táctiles (mínimo táctil). */
export const TOUCH_ICON = 'h-9 w-9 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11';

/**
 * Las acciones de un sermón, IGUALES en la tarjeta y en la fila (fase 3.2):
 * «Predicar» a la vista —es lo del domingo— y todo lo demás en el mismo menú
 * que el detalle (fase 2.4). «Ver» ya no es un botón: la tarjeta y el título
 * de la fila son el enlace. Publicar y compartir abren el detalle con la
 * acción pedida: publicar pasa por las revisiones, que necesitan el sermón
 * entero (la lista solo tiene el resumen).
 */
export const SermonRowActions: React.FC<SermonRowActionsProps> = ({ sermon, onDelete, onLink, onLinkPlan, onCreateVersion }) => {
    const { t } = useTranslation('sermons');
    const navigate = useNavigate();
    const { run, loading } = useSermonStatusAction();
    const estado = (a: 'unpublish' | 'archive' | 'unarchive') => () => void run(sermon.id, a).catch(() => undefined);

    return (
        <div className="relative z-10 flex items-center gap-0.5">
            <Button
                variant="ghost"
                size="icon"
                className={`${TOUCH_ICON} text-muted-foreground hover:text-foreground`}
                onClick={() => navigate(`/dashboard/sermons/${sermon.id}/preach`)}
                title={t('actions.preachMode')}
                aria-label={t('actions.preachMode')}
            >
                <Presentation className="h-4 w-4" />
            </Button>
            <SermonActionsMenu
                sermon={sermon}
                busy={loading}
                triggerClassName={`${TOUCH_ICON} text-muted-foreground hover:text-foreground`}
                handlers={{
                    edit: () => navigate(`/dashboard/sermons/${sermon.id}/edit`),
                    publish: () => navigate(`/dashboard/sermons/${sermon.id}?publicar=1`),
                    unpublish: estado('unpublish'),
                    archive: estado('archive'),
                    unarchive: estado('unarchive'),
                    ...(onCreateVersion ? { newVersion: onCreateVersion } : {}),
                    ...(onLink ? { linkProject: onLink } : {}),
                    ...(onLinkPlan ? { linkPlan: onLinkPlan } : {}),
                    share: () => navigate(`/dashboard/sermons/${sermon.id}?compartir=1`),
                    delete: onDelete,
                }}
            />
        </div>
    );
};
