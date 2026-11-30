import React from 'react';
import { sermonDeleteImpact, type AIProject, type SermonEntity } from '@dosfilos/domain';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { SermonDeleteImpactList } from '@/components/sermons/SermonDeleteImpactList';
import { SermonPlanLinkDialog } from '@/components/sermons/SermonPlanLinkDialog';
import { useTranslation } from '@/i18n';
import { LinkToProjectDialog } from './LinkToProjectDialog';
import { CreateVersionDialog } from './CreateVersionDialog';

export interface BulkDeleteRequest {
    ids: string[];
    surface: 'sermons' | 'studies';
}

interface Props {
    sermons: readonly SermonEntity[];
    userId: string | undefined;
    // Borrar uno
    toDelete: string | null;
    onCancelDelete: () => void;
    onConfirmDelete: () => void;
    deleting: boolean;
    // Borrar varios
    bulk: BulkDeleteRequest | null;
    onCancelBulk: () => void;
    onConfirmBulk: () => void;
    bulkDeleting: boolean;
    // Proyecto
    toLink: SermonEntity | null;
    projects: AIProject[];
    /** El id del sermón que se está vinculando, o null. */
    linking: string | null;
    onCloseLink: () => void;
    onLink: Parameters<typeof LinkToProjectDialog>[0]['onLink'];
    // Nueva versión
    toVersion: SermonEntity | null;
    creatingVersion: boolean;
    onCloseVersion: () => void;
    onConfirmVersion: Parameters<typeof CreateVersionDialog>[0]['onConfirm'];
    // Perícopa del plan
    toLinkPlan: string | null;
    onCloseLinkPlan: () => void;
    onLinkedPlan: () => void;
}

/** Los diálogos de la lista de sermones (fase 3.7: sacados de la página). */
export const SermonsListDialogs: React.FC<Props> = (p) => {
    const { t } = useTranslation('sermons');
    const aBorrar = p.toDelete ? p.sermons.find((s) => s.id === p.toDelete) : undefined;

    return (
        <>
            <AlertDialog open={!!p.toDelete} onOpenChange={(o) => !o && p.onCancelDelete()}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t('deleteDialog.title')}</AlertDialogTitle>
                        <AlertDialogDescription>{t('deleteDialog.description')}</AlertDialogDescription>
                    </AlertDialogHeader>
                    {aBorrar && <SermonDeleteImpactList impact={sermonDeleteImpact(aBorrar, p.sermons)} />}
                    <AlertDialogFooter>
                        <AlertDialogCancel>{t('deleteDialog.cancel')}</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={p.onConfirmDelete}
                            disabled={p.deleting}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            {p.deleting ? t('deleteDialog.deleting') : t('deleteDialog.confirm')}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog open={!!p.bulk} onOpenChange={(o) => !o && p.onCancelBulk()}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            {p.bulk?.surface === 'studies'
                                ? t('list.bulkTitleStudies', { count: p.bulk?.ids.length ?? 0 })
                                : t('list.bulkTitleSermons', { count: p.bulk?.ids.length ?? 0 })}
                        </AlertDialogTitle>
                        <AlertDialogDescription>{t('list.bulkDescription')}</AlertDialogDescription>
                        {/* Los títulos, no solo el número: el pastor ve QUÉ borra (revisión 2026-11-30). */}
                        <ul className="mt-2 max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-sm" data-testid="sermons-bulk-delete-titles">
                            {(p.bulk?.ids ?? []).map((id) => (
                                <li key={id}>{p.sermons.find((s) => s.id === id)?.title || id}</li>
                            ))}
                        </ul>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={p.bulkDeleting}>{t('list.bulkCancel')}</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={p.onConfirmBulk}
                            disabled={p.bulkDeleting}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            data-testid="sermons-bulk-delete-confirm"
                        >
                            {p.bulkDeleting ? t('list.deleting') : t('list.bulkConfirm', { count: p.bulk?.ids.length ?? 0 })}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <LinkToProjectDialog sermon={p.toLink} projects={p.projects} linking={p.linking} onClose={p.onCloseLink} onLink={p.onLink} />

            <CreateVersionDialog sermon={p.toVersion} creating={p.creatingVersion} onClose={p.onCloseVersion} onConfirm={p.onConfirmVersion} />

            {p.userId && (
                <SermonPlanLinkDialog
                    open={!!p.toLinkPlan}
                    onOpenChange={(o) => !o && p.onCloseLinkPlan()}
                    userId={p.userId}
                    sermonId={p.toLinkPlan}
                    onDone={p.onLinkedPlan}
                />
            )}
        </>
    );
};
