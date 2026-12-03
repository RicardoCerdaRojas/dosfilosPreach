import { useEffect } from 'react';
import { avisosDeCuentaService } from '@dosfilos/application';
import { useFirebase } from '@/context/firebase-context';
import { useImpersonation } from '@/hooks/useImpersonation';

/** La zona del navegador, o null si no se puede leer. */
export function zonaDelNavegador(): string | null {
    try {
        const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
        return typeof z === 'string' && z.length > 0 ? z : null;
    } catch {
        return null;
    }
}

/**
 * Guarda la zona horaria del pastor (fase 3 del relanzamiento): los correos
 * del ciclo de la prueba salen a las 9:00 de SU hora. No dibuja nada. Al
 * entrar como otro usuario no escribe: sería la zona del admin, no la suya.
 */
export function SincronizarZonaHoraria() {
    const { user } = useFirebase();
    const { isImpersonating } = useImpersonation();
    const uid = user?.uid ?? null;

    useEffect(() => {
        if (!uid || isImpersonating) return;
        const zona = zonaDelNavegador();
        if (!zona) return;
        avisosDeCuentaService.sincronizarZonaHoraria(uid, zona).catch(() => undefined);
    }, [uid, isImpersonating]);

    return null;
}
