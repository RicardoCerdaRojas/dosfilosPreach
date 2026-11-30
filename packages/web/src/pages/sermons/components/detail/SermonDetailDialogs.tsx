import React from 'react';
import { useTranslation } from 'react-i18next';
import { sermonDeleteImpact, type SermonEntity, type SermonSeriesEntity } from '@dosfilos/domain';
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
import { LogPreachingDialog } from './LogPreachingDialog';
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
    const { log } = p.actions;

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

            <LogPreachingDialog
                open={p.open === 'log'}
                onOpenChange={(o) => p.setOpen(o ? 'log' : null)}
                logDate={log.date}
                logLocation={log.location}
                logDuration={log.duration}
                logNotes={log.notes}
                logging={log.logging}
                onDateChange={log.setDate}
                onLocationChange={log.setLocation}
                onDurationChange={log.setDuration}
                onNotesChange={log.setNotes}
                onSubmit={async () => {
                    if (await log.submit()) p.setOpen(null);
                }}
            />

            <SermonHistoryDialog
                open={p.open === 'history'}
                onOpenChange={(o) => p.setOpen(o ? 'history' : null)}
                sermon={p.sermon}
                series={p.series}
                onAddLog={() => p.setOpen('log')}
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
