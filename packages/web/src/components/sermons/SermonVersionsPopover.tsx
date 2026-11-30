import React from 'react';
import { Link } from 'react-router-dom';
import { GitBranch } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SermonStatus } from '@dosfilos/domain';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SermonStatusChip } from '@/components/sermons/SermonStatusChip';
import { cn } from '@/lib/utils';

export interface VersionedSermon {
    id: string;
    title: string;
    status: SermonStatus;
    updatedAt: Date;
    versionLabel?: string | undefined;
}

interface SermonVersionsPopoverProps {
    /** El original y sus versiones, en orden (v2, v3…). */
    root: VersionedSermon;
    versions: readonly VersionedSermon[];
    /** El que se está mirando (en el detalle): se marca y no es enlace. */
    currentId?: string;
    className?: string;
}

/**
 * Las versiones de un sermón, en un solo lugar para la tarjeta, la fila y el
 * detalle (fase 3). Antes la tarjeta las escondía en un carrusel, la fila en
 * un globo propio y el detalle no las mostraba: el fundador no encontró las
 * versiones que dejó la unificación (2026-11-30).
 *
 * Sin versiones no dibuja nada. El chip usa el tono «subtle» de info, que pasa
 * AA (el `text-info` de antes daba 2,6–2,9:1).
 */
export const SermonVersionsPopover: React.FC<SermonVersionsPopoverProps> = ({ root, versions, currentId, className }) => {
    const { t, i18n } = useTranslation('sermons');
    if (versions.length === 0) return null;
    const todas = [root, ...versions];

    return (
        <Popover>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    data-testid="sermon-versions-trigger"
                    className={cn(
                        'relative z-10 inline-flex min-h-[28px] items-center gap-1 rounded-full border border-info/30 bg-info-subtle px-2.5 py-0.5 text-xs font-medium text-info-subtle-foreground',
                        'transition-colors hover:border-info/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        className,
                    )}
                >
                    <GitBranch className="h-3 w-3" aria-hidden />
                    {t('versionsExtra.open', { count: versions.length })}
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[22rem] max-w-[calc(100vw-2rem)] p-2">
                <p className="px-2 pb-2 pt-1 text-xs font-semibold text-muted-foreground">{t('versionsExtra.title')}</p>
                <ul className="divide-y divide-border" data-testid="sermon-versions-list">
                    {todas.map((v, i) => {
                        const actual = v.id === currentId;
                        const nombre = i === 0 ? t('versions.original') : v.versionLabel || v.title;
                        const fecha = v.updatedAt.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' });
                        const cuerpo = (
                            <>
                                <span className="shrink-0 rounded border border-border px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                                    {i === 0 ? 'v1' : `v${i + 1}`}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="line-clamp-2 block text-[13px] font-medium leading-snug text-foreground" title={nombre}>{nombre}</span>
                                    <span className="block text-[11px] text-muted-foreground">
                                        {fecha}
                                        {actual && <> · {t('versionsExtra.current')}</>}
                                    </span>
                                </span>
                                <SermonStatusChip status={v.status} />
                            </>
                        );
                        return (
                            <li key={v.id}>
                                {actual ? (
                                    <div className="flex items-center gap-2 rounded-md bg-muted/60 px-2 py-2" aria-current="page">{cuerpo}</div>
                                ) : (
                                    <Link
                                        to={`/dashboard/sermons/${v.id}`}
                                        className="flex items-center gap-2 rounded-md px-2 py-2 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                        {cuerpo}
                                    </Link>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </PopoverContent>
        </Popover>
    );
};
