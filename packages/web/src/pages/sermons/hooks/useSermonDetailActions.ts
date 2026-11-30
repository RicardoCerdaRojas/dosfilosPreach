import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { exportService, sermonService } from '@dosfilos/application';
import { sermonFileName, type PreachingLog, type SermonEntity, type SermonPrintOptions } from '@dosfilos/domain';
import { useInvalidateSermonList } from '@/hooks/use-sermons';
import { parseLocalDate, todayLocalInput } from '@/lib/dateUtils';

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

    const [logDate, setLogDate] = useState(() => todayLocalInput());
    const [logLocation, setLogLocation] = useState('');
    const [logDuration, setLogDuration] = useState('45');
    const [logNotes, setLogNotes] = useState('');
    const [logging, setLogging] = useState(false);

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

    /** Devuelve true si se registró (el diálogo se cierra). */
    const logPreaching = async (): Promise<boolean> => {
        if (!sermon) return false;
        setLogging(true);
        try {
            const log: PreachingLog = {
                // Día local: `new Date('2026-11-29')` es medianoche UTC y en América
                // se mostraba como el 28 (revisión 2026-11-30).
                date: parseLocalDate(logDate) ?? new Date(),
                location: logLocation,
                durationMinutes: parseInt(logDuration) || 0,
                notes: logNotes,
            };
            // Se AGREGA en el servidor: armar la lista desde lo que hay en pantalla
            // borraba la predicación registrada en otro lugar (revisión 2026-11-30).
            await sermonService.logPreaching(sermon.id, log);
            void invalidarLista();
            toast.success(t('toast.logSuccess'));
            setLogLocation('');
            setLogNotes('');
            void reload();
            return true;
        } catch (error) {
            console.error('Error logging preaching:', error);
            toast.error(t('toast.logError'));
            return false;
        } finally {
            setLogging(false);
        }
    };

    return {
        exporting, exportPdf, exportDocx,
        sharing, copied, toggleShare, copyLink,
        log: { date: logDate, location: logLocation, duration: logDuration, notes: logNotes, logging, setDate: setLogDate, setLocation: setLogLocation, setDuration: setLogDuration, setNotes: setLogNotes, submit: logPreaching },
    };
}
