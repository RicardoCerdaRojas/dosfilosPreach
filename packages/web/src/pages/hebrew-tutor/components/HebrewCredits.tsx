import { useTranslation } from 'react-i18next';

/**
 * Créditos de lo que muestra el tutor de hebreo (texto, morfología, sintaxis
 * y léxico). Las licencias CC BY piden atribución donde se usa el dato; hasta
 * la fase 5c el tutor no mostraba ninguna.
 */
export function HebrewCredits() {
    const { t } = useTranslation('hebrewTutor');
    return (
        <p className="border-t border-border/60 pt-3 text-[11px] leading-relaxed text-muted-foreground" data-testid="creditos-hebreo">
            {t('verseAnalyzer.credits')}
        </p>
    );
}
