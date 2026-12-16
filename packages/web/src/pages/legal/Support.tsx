import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from '@/i18n';

import { LegalText, countOf } from './LegalText';

/**
 * Soporte de la app para tablet.
 *
 * App Store Connect pide una URL de soporte que lleve a una forma real de
 * contacto; la raíz de la web no la tenía. Es pública: la abre quien todavía
 * no tiene cuenta, y el revisor de Apple.
 */
export function SupportPage() {
    const { t } = useTranslation('legal');
    const faqCount = countOf(t, 'support.faq');

    return (
        <div className="max-w-3xl mx-auto px-6 py-12">
            <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-6">
                <ArrowLeft className="h-4 w-4" />
                {t('back')}
            </Link>

            <h1 className="text-3xl font-bold tracking-tight mb-2">{t('support.title')}</h1>
            <p className="text-sm text-muted-foreground mb-8">{t('support.lead')}</p>

            <div className="prose prose-slate dark:prose-invert max-w-none">
                <h2>{t('support.contactTitle')}</h2>
                {Array.from({ length: countOf(t, 'support.contact') }, (_, i) => (
                    <p key={i}>
                        <LegalText t={t} k={`support.contact.${i}`} />
                    </p>
                ))}

                <h2>{t('support.faqTitle')}</h2>
                {Array.from({ length: faqCount }, (_, i) => (
                    <section key={i}>
                        <h3>{t(`support.faq.${i}.q`)}</h3>
                        <p>
                            <LegalText t={t} k={`support.faq.${i}.a`} />
                        </p>
                    </section>
                ))}

                <h2>{t('support.legalTitle')}</h2>
                <ul>
                    <li><Link to="/privacy">{t('privacy.title')}</Link></li>
                    <li><Link to="/terms">{t('support.termsLink')}</Link></li>
                </ul>
            </div>
        </div>
    );
}
