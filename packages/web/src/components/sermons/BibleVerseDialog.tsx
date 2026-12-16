import React, { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LocalBibleService } from '@/services/LocalBibleService';
import { RVR1960_COPYRIGHT } from '@dosfilos/domain';

/**
 * El texto de una referencia bíblica, en un diálogo: el MISMO para el detalle
 * y el púlpito (fase 5; antes había dos copias). `reference` null = cerrado.
 */
export const BibleVerseDialog: React.FC<{ reference: string | null; onClose: () => void; textClassName?: string }> = ({ reference, onClose, textClassName }) => {
    const { t } = useTranslation('sermonDetail');
    const [text, setText] = useState<string | null>(null);
    const [version, setVersion] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!reference) return;
        let vivo = true;
        setLoading(true);
        setText(null);
        try {
            const v = LocalBibleService.getVerses(reference);
            if (!vivo) return;
            setText(v || t('preachMode.bible.notFound'));
            setVersion(v ? LocalBibleService.getVersionName(reference) : '');
        } catch {
            if (vivo) {
                setText(t('preachMode.bible.error'));
                setVersion('');
            }
        } finally {
            if (vivo) setLoading(false);
        }
        return () => {
            vivo = false;
        };
    }, [reference, t]);

    return (
        <Dialog open={!!reference} onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 font-bible text-xl">
                        <BookOpen className="h-5 w-5 text-primary-text" aria-hidden />
                        {reference}
                    </DialogTitle>
                </DialogHeader>
                <div className="min-h-[100px] py-4">
                    {loading ? (
                        <div className="flex justify-center py-8" role="status">
                            <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                        </div>
                    ) : (
                        <div className={textClassName ?? 'max-h-[60vh] overflow-y-auto pr-2 font-bible text-lg leading-relaxed'}>{text}</div>
                    )}
                    <div className="mt-4 text-right text-xs text-muted-foreground">
                        {version && t('preachMode.bible.source', { version })}
                    </div>
                    {/* La línea de derechos de la RVR1960, sin «Utilizado con permiso»: la
                        plataforma la muestra por su cuenta (ver RVR1960_COPYRIGHT). */}
                    {/1960/.test(version) && (
                        <p className="mt-2 text-[11px] leading-snug text-muted-foreground">{RVR1960_COPYRIGHT}</p>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
};
