import { Sparkles, ShieldAlert, PauseCircle } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/i18n';
import { useExegesisQuota } from '@/hooks/exegesis/useExegesisQuota';
import { useSubscription } from '@/hooks/useSubscription';
import { modoDelAviso, type Modo } from './modoDelAviso';
import { ExegesisOutOfCreditsDialog } from './ExegesisOutOfCreditsDialog';

interface ExegesisQuotaBadgeProps {
    /**
     * Optional handler when the user clicks "Comprar pack" inside the
     * out-of-credits dialog. Wire to `setCreditPacksOpen(true)` (or
     * the dialog the surface uses for pack purchase).
     */
    onBuyPacks?: () => void;
    /** Optional handler for "Upgrade plan" — wires to settings/billing nav. */
    onUpgradePlan?: () => void;
    /**
     * Visual size. `'compact'` for inline header chip, `'banner'` for
     * full-width contextual banner on module landing pages.
     */
    variant?: 'compact' | 'banner';
}

/**
 * Persistent quota indicator. Two visual modes:
 *
 *   - `'compact'` (default): pill chip "{N} estudios" with severity color
 *     by `capState`. Click opens the out-of-credits dialog (always
 *     useful, even when state is `ok` — it shows the breakdown).
 *   - `'banner'`: full-width card. Used on module landing pages so the
 *     user sees their ceiling before starting work.
 *
 * Hidden when the user isn't authenticated or the balance hasn't
 * loaded yet (avoids flash of empty state).
 */
export function ExegesisQuotaBadge({
    onBuyPacks,
    onUpgradePlan,
    variant = 'compact',
}: ExegesisQuotaBadgeProps) {
    const { t } = useTranslation('exegesis');
    const quota = useExegesisQuota();
    const { vista } = useSubscription();
    const [outOfCreditsOpen, setOutOfCreditsOpen] = useState(false);

    // Sin la cuenta todavía no se sabe si es pausa o tope: mejor nada que un
    // aviso que cambia de tono al llegar el perfil.
    if (!quota || !vista) return null;

    const modo = modoDelAviso(quota, vista);
    const tone = TONE_BY_MODE[modo];
    const Icon = modo === 'pausada' ? PauseCircle : modo === 'ok' || modo === 'noIncluida' ? Sparkles : ShieldAlert;
    const titulo = modo === 'pausada' ? t('quota.badge.pausadaTitle')
        : modo === 'noIncluida' ? t('quota.badge.noAccessTitle')
            : t('quota.badge.bannerTitle', { studies: quota.remainingStudies.toFixed(1) });
    const pista = modo === 'pausada' ? t('quota.badge.pausadaHint')
        : modo === 'noIncluida' ? t('quota.badge.noAccessHint')
            : modo === 'hard-cap' ? t('quota.badge.hardCapHint')
                : modo === 'soft-warn' ? t('quota.badge.softWarnHint')
                    : t('quota.badge.okHint');
    const corto = modo === 'pausada' ? t('quota.badge.compactPausada')
        : modo === 'noIncluida' ? t('quota.badge.compactNoAccess')
            : t('quota.badge.compactRemaining', { studies: quota.remainingStudies.toFixed(1) });

    if (variant === 'banner') {
        return (
            <>
                <button
                    type="button"
                    onClick={() => setOutOfCreditsOpen(true)}
                    className={cn(
                        'w-full text-left rounded-lg border px-4 py-3 flex items-center gap-3 transition-colors',
                        tone.bannerClass,
                    )}
                >
                    <Icon className={cn('h-5 w-5 shrink-0', tone.iconClass)} />
                    <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold">{titulo}</p>
                        <p className={cn('text-xs mt-0.5', tone.hintClass)}>{pista}</p>
                    </div>
                    <span className="text-[11px] underline">{t('quota.badge.actionCta')}</span>
                </button>
                <ExegesisOutOfCreditsDialog
                    open={outOfCreditsOpen}
                    onOpenChange={setOutOfCreditsOpen}
                    onBuyPacks={onBuyPacks}
                    onUpgradePlan={onUpgradePlan}
                />
            </>
        );
    }

    return (
        <>
            <button
                type="button"
                onClick={() => setOutOfCreditsOpen(true)}
                className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors',
                    tone.compactClass,
                )}
                title={t('quota.badge.compactTooltip')}
            >
                <Icon className="h-3 w-3" />
                <span className="font-medium">{corto}</span>
            </button>
            <ExegesisOutOfCreditsDialog
                open={outOfCreditsOpen}
                onOpenChange={setOutOfCreditsOpen}
                onBuyPacks={onBuyPacks}
                onUpgradePlan={onUpgradePlan}
            />
        </>
    );
}

/** Sobrio como la franja del acceso esencial: una pausa no es una falla. */
const TONO_SOBRIO = {
    iconClass: 'text-primary',
    compactClass: 'border-primary/20 bg-primary/5 text-foreground hover:bg-primary/10',
    bannerClass: 'border-primary/20 bg-primary/5 text-foreground hover:bg-primary/10',
    // Texto pleno: el gris atenuado sobre el tinte queda bajo 4,5:1 (AA).
    hintClass: 'text-foreground',
};

const TONE_BY_MODE: Record<Modo, {
    iconClass: string;
    compactClass: string;
    bannerClass: string;
    hintClass: string;
}> = {
    ok: {
        iconClass: 'text-success',
        compactClass: 'border-success/30 bg-success-subtle text-success-subtle-foreground hover:bg-success-subtle/80',
        bannerClass: 'border-success/30 bg-success-subtle text-success-subtle-foreground hover:bg-success-subtle/80',
        hintClass: 'opacity-90',
    },
    'soft-warn': {
        iconClass: 'text-warning',
        compactClass: 'border-warning/30 bg-warning-subtle text-warning-subtle-foreground hover:bg-warning-subtle/80',
        bannerClass: 'border-warning/30 bg-warning-subtle text-warning-subtle-foreground hover:bg-warning-subtle/80',
        hintClass: 'opacity-90',
    },
    'hard-cap': {
        iconClass: 'text-destructive',
        compactClass: 'border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/15',
        bannerClass: 'border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/15',
        hintClass: 'opacity-90',
    },
    pausada: TONO_SOBRIO,
    noIncluida: TONO_SOBRIO,
};
