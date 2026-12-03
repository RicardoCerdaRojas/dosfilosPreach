import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useFirebase } from '@/context/firebase-context';
import { i18n } from '@/i18n';
import { destinoDeLaRaiz } from '@/lib/destinoDeLaRaiz';

/**
 * La raíz de la app (relanzamiento, fase 5). Antes mostraba una copia en React
 * del landing que se desfasó del de marketing (Astro, preach.dosfilos.com):
 * precios, «Free», consejería. Ahora hay un solo landing:
 *   - con sesión → el panel;
 *   - sin sesión → el landing de marketing, en el idioma de la app y con la
 *     misma consulta (utm, fbclid) y el mismo ancla, para no perder la
 *     atribución de una campaña que apunte aquí.
 * En desarrollo va al inicio de sesión: el landing de producción no sirve aquí.
 */

export function RaizDeLaApp() {
    const { user } = useFirebase();
    const irAlLanding = !user && !import.meta.env.DEV;

    useEffect(() => {
        if (!irAlLanding) return;
        window.location.replace(destinoDeLaRaiz(window.location.search, window.location.hash, i18n.language));
    }, [irAlLanding]);

    if (user) return <Navigate to="/dashboard" replace />;
    if (!irAlLanding) return <Navigate to="/login" replace />;
    return null;
}
