import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslation } from '@/i18n';
import { adminConfessionService, type ApproveDoctrineLevelsArgs } from '@dosfilos/application';

/**
 * Aprueba en lote los niveles doctrinales que el fundador tiene a la vista
 * (2026-12-05). El servidor solo marca las que tienen nivel y no estaban
 * revisadas; el aviso dice cuántas fueron.
 */
export function useApproveDoctrineLevels() {
    const [isLoading, setIsLoading] = useState(false);
    const { t } = useTranslation('admin');

    const approve = async (args: ApproveDoctrineLevelsArgs): Promise<boolean> => {
        setIsLoading(true);
        try {
            const { approved } = await adminConfessionService.approveDoctrineLevels(args);
            toast.success(t('confessions.toasts.approveSuccess', { count: approved }));
            return true;
        } catch (error: any) {
            console.error('Error approving doctrine levels:', error);
            toast.error(error.message || t('confessions.toasts.approveError'));
            return false;
        } finally {
            setIsLoading(false);
        }
    };

    return { approve, isLoading };
}
