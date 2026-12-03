import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, X } from 'lucide-react';
import { useTranslation } from '@/i18n';
import { useSubscription } from '@/hooks/useSubscription';

const CLAVE_SESION = 'dosfilos_franja_esencial_cerrada';

function leerCerrada(): boolean {
    try {
        return window.sessionStorage.getItem(CLAVE_SESION) === '1';
    } catch {
        return false;
    }
}

/**
 * La franja fija y sobria del acceso esencial (fase 2, §5): recuerda que su
 * trabajo sigue ahí e invita a elegir plan. Se cierra por sesión, nunca para
 * siempre: al abrir la app otra vez vuelve.
 */
export function FranjaDelEsencial() {
    const { t } = useTranslation('navigation');
    const { vista } = useSubscription();
    const [cerrada, setCerrada] = useState(leerCerrada);

    if (vista?.estado !== 'esencial' || cerrada) return null;

    const cerrar = () => {
        setCerrada(true);
        try {
            window.sessionStorage.setItem(CLAVE_SESION, '1');
        } catch {
            // Sin sessionStorage la franja se cierra solo en esta vista.
        }
    };

    return (
        <div
            role="region"
            aria-label={t('franjaEsencial.etiqueta')}
            className="flex items-center gap-3 border-b border-primary/20 bg-primary/5 px-4 py-2 text-sm text-foreground"
            data-testid="franja-esencial"
        >
            <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <p className="min-w-0 flex-1 leading-snug">
                <span className="font-semibold">{t('franjaEsencial.titulo')}</span>
                <span className="text-muted-foreground"> · {t('franjaEsencial.texto')}</span>
            </p>
            <Link
                to="/dashboard/subscription"
                className="shrink-0 rounded-md bg-primary-solid px-3 py-1.5 text-xs font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
                {t('franjaEsencial.elegirPlan')}
            </Link>
            <button
                type="button"
                onClick={cerrar}
                aria-label={t('franjaEsencial.cerrar')}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
                <X className="h-4 w-4" aria-hidden="true" />
            </button>
        </div>
    );
}
