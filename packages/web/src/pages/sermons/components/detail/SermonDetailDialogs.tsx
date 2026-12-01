import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sermonDeleteImpact, type PreachingLog, type SermonEntity, type SermonSeriesEntity } from '@dosfilos/domain';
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
import { SermonPublishDialogs } from '@/components/sermons/SermonPublishDialogs';
import type { useSermonPublishFlow } from '@/hooks/useSermonPublishFlow';
import { CreateVersionDialog } from '../list/CreateVersionDialog';
import { ShareSermonDialog } from './ShareSermonDialog';
import { PreachingLogDialog } from './PreachingLogDialog';
import { SermonHistoryDialog } from './SermonHistoryDialog';
import type { useSermonDetailActions } from '../../hooks/useSermonDetailActions';

export type SermonDetailDialog = 'delete' | 'share' | 'log' | 'history' | 'linkPlan' | 'newVersion' | null;

interface Props {
    sermon: SermonEntity;
    userId: string | undefined;
    series: SermonSeriesEntity | null;
    /** Las versiones, para el aviso de borrar. */
    family: readonly SermonEntity[];
    open: SermonDetailDialog;
    setOpen: (d: SermonDetailDialog) => void;
    actions: ReturnType<typeof useSermonDetailActions>;
    publishFlow: ReturnType<typeof useSermonPublishFlow>;
    onReviewMarkers: () => void;
    deleting: boolean;
    onDelete: () => void;
    creatingVersion: boolean;
    onCloseVersion: () => void;
    onConfirmVersion: Parameters<typeof CreateVersionDialog>[0]['onConfirm'];
    onChanged: () => void;
}

/** Los diálogos del detalle (fase 4: sacados de la página). */
export const SermonDetailDialogs: React.FC<Props> = (p) => {
    const { t } = useTranslation('sermonDetail');
    const cerrar = (o: boolean) => !o && p.setOpen(null);
    // El registro que se corrige (desde el historial); null = uno nuevo.
    const [corrigiendo, setCorrigiendo] = useState<PreachingLog | null>(null);

    return (
        <>
            {p.userId && (
                <SermonPlanLinkDialog open={p.open === 'linkPlan'} onOpenChange={cerrar} userId={p.userId} sermonId={p.sermon.id} onDone={p.onChanged} />
            )}

            <AlertDialog open={p.open === 'delete'} onOpenChange={cerrar}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t('dialogs.delete.title')}</AlertDialogTitle>
                        <AlertDialogDescription>{t('dialogs.delete.description', { title: p.sermon.title })}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <SermonDeleteImpactList impact={sermonDeleteImpact(p.sermon, p.family)} />
                    <AlertDialogFooter>
                        <AlertDialogCancel>{t('dialogs.delete.cancel')}</AlertDialogCancel>
                        <AlertDialogAction onClick={p.onDelete} disabled={p.deleting} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                            {p.deleting ? t('dialogs.delete.deleting') : t('dialogs.delete.confirm')}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <ShareSermonDialog
                open={p.open === 'share'}
                onOpenChange={(o) => p.setOpen(o ? 'share' : null)}
                sermon={p.sermon}
                sharing={p.actions.sharing}
                copied={p.actions.copied}
                onShareToggle={p.actions.toggleShare}
                onCopyLink={p.actions.copyLink}
            />

            <PreachingLogDialog
                open={p.open === 'log'}
                onOpenChange={(o) => {
                    if (!o) setCorrigiendo(null);
                    p.setOpen(o ? 'log' : corrigiendo ? 'history' : null);
                }}
                title={corrigiendo ? t('log.editTitle') : t('dialogs.log.title')}
                description={corrigiendo ? undefined : t('dialogs.log.description')}
                {...(corrigiendo ? { initial: corrigiendo, editing: true } : {})}
                submitLabel={t('dialogs.log.save')}
                onSubmit={(log) => (corrigiendo ? p.actions.replaceLog(corrigiendo, log) : p.actions.logPreaching(log))}
            />

            <SermonHistoryDialog
                open={p.open === 'history'}
                onOpenChange={(o) => p.setOpen(o ? 'history' : null)}
                sermon={p.sermon}
                series={p.series}
                onAddLog={() => {
                    setCorrigiendo(null);
                    p.setOpen('log');
                }}
                onEditLog={(log) => {
                    setCorrigiendo(log);
                    p.setOpen('log');
                }}
                onDeleteLog={(log) => p.actions.replaceLog(log, null)}
            />

            <SermonPublishDialogs flow={p.publishFlow} onReviewMarkers={p.onReviewMarkers} />

            <CreateVersionDialog
                sermon={p.open === 'newVersion' ? p.sermon : null}
                creating={p.creatingVersion}
                onClose={() => {
                    p.setOpen(null);
                    p.onCloseVersion();
                }}
                onConfirm={p.onConfirmVersion}
            />
        </>
    );
};
