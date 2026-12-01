import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GitBranch, ArrowUpRight, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useSermonQuickEdits } from '@/hooks/use-sermons';
import { sermonService } from '@dosfilos/application';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n';

interface SermonVersionBannerProps {
    /** The open version (to edit its occasion). */
    sermonId?: string;
    /** Root sermon id this sermon is a version of. */
    versionOf: string;
    /** Optional occasion label for this version. */
    versionLabel?: string;
}

/**
 * Detail-page strip shown when the open sermon is a version of another. Makes
 * it unmistakable that this is NOT the original and links back to it. Loads the
 * original's title lazily for context; falls back to a generic label if the
 * read fails.
 */
export const SermonVersionBanner: React.FC<SermonVersionBannerProps> = ({ sermonId, versionOf, versionLabel }) => {
    const { t } = useTranslation('sermons');
    const navigate = useNavigate();
    const [rootTitle, setRootTitle] = useState<string | null>(null);
    // 6.5 — la ocasión de la versión se corrige aquí mismo.
    const { setOccasion, saving } = useSermonQuickEdits();
    const [editando, setEditando] = useState(false);
    const [ocasion, setOcasion] = useState(versionLabel ?? '');

    useEffect(() => {
        let alive = true;
        sermonService
            .getSermon(versionOf)
            .then((root) => {
                if (alive) setRootTitle(root?.title ?? null);
            })
            .catch(() => {
                if (alive) setRootTitle(null);
            });
        return () => {
            alive = false;
        };
    }, [versionOf]);

    return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-info/20 bg-info/5 px-4 py-2.5">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-info-subtle-foreground">
                <GitBranch className="h-3.5 w-3.5" />
                {t('versions.badge')}
            </span>
            {versionLabel && (
                <span className="text-[13px] text-foreground truncate max-w-full" title={versionLabel}>
                    {versionLabel}
                </span>
            )}
            {sermonId && (
                <Popover open={editando} onOpenChange={(o) => { if (!saving) { setEditando(o); if (o) setOcasion(versionLabel ?? ''); } }}>
                    <PopoverTrigger asChild>
                        <Button variant="ghost" size="sm" className="h-7 gap-1 text-info-subtle-foreground" data-testid="version-occasion-edit">
                            <Pencil className="h-3 w-3" aria-hidden />
                            {t('versions.editOccasion')}
                        </Button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-72">
                        <form
                            className="flex gap-2"
                            onSubmit={async (e) => {
                                e.preventDefault();
                                try {
                                    await setOccasion(sermonId, ocasion.trim() || null);
                                    toast.success(t('versions.occasionSaved'));
                                    setEditando(false);
                                } catch {
                                    toast.error(t('versions.occasionFailed'));
                                }
                            }}
                        >
                            <Input value={ocasion} onChange={(e) => setOcasion(e.target.value)} placeholder={t('versions.labelPlaceholder')} aria-label={t('versions.labelField')} data-testid="version-occasion-input" />
                            <Button type="submit" size="sm" disabled={saving}>{t('versions.save')}</Button>
                        </form>
                    </PopoverContent>
                </Popover>
            )}
            <span className="text-[12px] text-muted-foreground truncate max-w-full">
                {rootTitle
                    ? t('versions.bannerOf', { title: rootTitle })
                    : t('versions.bannerOfGeneric')}
            </span>
            <Button
                variant="ghost"
                size="sm"
                className="h-7 ml-auto text-info-subtle-foreground hover:text-info-subtle-foreground"
                onClick={() => navigate(`/dashboard/sermons/${versionOf}`)}
            >
                {t('versions.viewOriginal')}
                <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
            </Button>
        </div>
    );
};
