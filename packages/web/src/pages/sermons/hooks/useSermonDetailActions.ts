import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { exportService, sermonService } from '@dosfilos/application';
import { sermonFileName, type PreachingLog, type SermonEntity, type SermonPrintOptions } from '@dosfilos/domain';
import { useInvalidateSermonList } from '@/hooks/use-sermons';

/**
 * Lo que el detalle hace con el sermón abierto, fuera de la página (fase 4,
 * la página tenía 635 líneas): exportar a PDF y Word, compartir y registrar
 * una predicación. Misma lógica que antes, en su lugar.
 */
export function useSermonDetailActions(sermon: SermonEntity | null | undefined, printOptions: () => SermonPrintOptions, reload: () => Promise<unknown> | void) {
    const { t } = useTranslation('sermonDetail');
    const invalidarLista = useInvalidateSermonList();
    const [exporting, setExporting] = useState(false);
    const [sharing, setSharing] = useState(false);
    const [copied, setCopied] = useState(false);

    const exportPdf = async () => {
        if (!sermon) return;
        try {
            setExporting(true);
            await exportService.exportSermonToPdf(sermon, printOptions());
            toast.success(t('toast.exportSuccess'));
        } catch (error) {
            console.error('Error exporting sermon:', error);
            toast.error(t('toast.exportError'));
        } finally {
            setExporting(false);
        }
    };

    const exportDocx = async () => {
        if (!sermon) return;
        try {
            setExporting(true);
            const { exportSermonToDocx } = await import('@/lib/sermon/exportSermonToDocx');
            const blob = await exportSermonToDocx(sermon, printOptions());
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = sermonFileName(sermon.title, 'docx');
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            toast.success(t('toast.exportSuccess'));
        } catch (error) {
            console.error('Error exporting sermon to docx:', error);
            toast.error(t('toast.exportError'));
        } finally {
            setExporting(false);
        }
    };

    const toggleShare = async (checked: boolean) => {
        if (!sermon) return;
        try {
            setSharing(true);
            if (checked) {
                await sermonService.shareSermon(sermon.id);
                toast.success(t('toast.shared'));
            } else {
                await sermonService.unshareSermon(sermon.id);
                toast.success(t('toast.unshared'));
            }
            void invalidarLista();
            // Se espera la relectura (silenciosa) para que el interruptor y el
            // enlace cambien juntos, sin desmontar la página.
            await reload();
        } catch (error) {
            console.error('Error sharing sermon:', error);
            toast.error(t('toast.shareError'));
        } finally {
            setSharing(false);
        }
    };

    const copyLink = () => {
        if (!sermon?.shareToken) return;
        void navigator.clipboard.writeText(`${window.location.origin}/share/${sermon.shareToken}`);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        toast.success(t('toast.copied'));
    };

    /** Agrega una predicación. Devuelve true si se registró (el diálogo se cierra). */
    const logPreaching = async (log: PreachingLog): Promise<boolean> => {
        if (!sermon) return false;
        try {
            // Se AGREGA en el servidor: armar la lista desde lo que hay en pantalla
            // borraba la predicación registrada en otro lugar (revisión 2026-11-30).
            await sermonService.logPreaching(sermon.id, log);
            void invalidarLista();
            toast.success(t('toast.logSuccess'));
            void reload();
            return true;
        } catch (error) {
            console.error('Error logging preaching:', error);
            toast.error(t('toast.logError'));
            return false;
        }
    };

    /** Corrige (`next`) o borra (`null`) un registro (fase 5.2). */
    const replaceLog = async (original: PreachingLog, next: PreachingLog | null): Promise<boolean> => {
        if (!sermon) return false;
        try {
            await sermonService.replacePreachingLog(sermon.id, original, next);
            void invalidarLista();
            toast.success(next ? t('log.updated') : t('log.deleted'));
            void reload();
            return true;
        } catch (error: any) {
            // Mensajes propios, no los del servidor (en inglés).
            toast.error(/ya no está/.test(String(error?.message)) ? t('log.gone') : t('toast.logError'));
            return false;
        }
    };

    return {
        exporting, exportPdf, exportDocx,
        sharing, copied, toggleShare, copyLink,
        logPreaching, replaceLog,
    };
}
