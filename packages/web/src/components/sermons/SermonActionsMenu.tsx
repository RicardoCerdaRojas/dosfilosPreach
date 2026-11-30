import React, { Fragment } from 'react';
import {
    Archive,
    ArchiveRestore,
    CopyPlus,
    Download,
    FolderKanban,
    Globe,
    MoreVertical,
    Pencil,
    Presentation,
    Send,
    Share2,
    Trash2,
    Undo2,
    ListOrdered,
    History,
    CalendarCheck,
    type LucideIcon,
} from 'lucide-react';
import type { SermonStatus } from '@dosfilos/domain';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { sermonMenuGroups, type SermonMenuItemId } from '@/lib/sermonMenu';

const ICONOS: Record<SermonMenuItemId, LucideIcon> = {
    preach: Presentation,
    edit: Pencil,
    publish: Send,
    unpublish: Undo2,
    archive: Archive,
    unarchive: ArchiveRestore,
    newVersion: CopyPlus,
    linkProject: FolderKanban,
    linkPlan: ListOrdered,
    logPreaching: CalendarCheck,
    history: History,
    share: Share2,
    viewPublic: Globe,
    exportPdf: Download,
    exportDocx: Download,
    delete: Trash2,
};

export type SermonMenuHandlers = Partial<Record<SermonMenuItemId, () => void>>;

interface SermonActionsMenuProps {
    sermon: { status: SermonStatus; isShared?: boolean | undefined; title?: string };
    /** Lo que esta pantalla puede hacer. Lo que falta no se muestra. */
    handlers: SermonMenuHandlers;
    /** Mientras corre una acción, el menú no ofrece otra. */
    busy?: boolean;
    triggerClassName?: string;
}

/**
 * El menú de un sermón, igual en la tarjeta, la fila y el detalle (fase 2.4).
 * Qué ofrece según el estado lo decide `sermonMenuGroups`.
 */
export const SermonActionsMenu: React.FC<SermonActionsMenuProps> = ({ sermon, handlers, busy = false, triggerClassName }) => {
    const { t } = useTranslation('sermons');
    const disponibles = new Set(Object.keys(handlers).filter((k) => handlers[k as SermonMenuItemId]) as SermonMenuItemId[]);
    const grupos = sermonMenuGroups(sermon, disponibles);

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    className={cn('h-8 w-8', triggerClassName)}
                    aria-label={sermon.title ? t('menu.openFor', { title: sermon.title }) : t('menu.open')}
                    title={t('menu.open')}
                    data-testid="sermon-actions-menu"
                >
                    <MoreVertical className="h-4 w-4" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[14rem]">
                {grupos.map((grupo, i) => (
                    <Fragment key={grupo.join()}>
                        {i > 0 && <DropdownMenuSeparator />}
                        {grupo.map((id) => {
                            const Icono = ICONOS[id];
                            return (
                                <DropdownMenuItem
                                    key={id}
                                    disabled={busy}
                                    onClick={handlers[id]}
                                    data-testid={`sermon-menu-${id}`}
                                    className={id === 'delete' ? 'text-destructive focus:text-destructive' : undefined}
                                >
                                    <Icono className="mr-2 h-4 w-4" aria-hidden />
                                    {t(`menu.items.${id}`)}
                                </DropdownMenuItem>
                            );
                        })}
                    </Fragment>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
};
