import { useEffect } from 'react';

type WakeLockSentinelLike = { release: () => Promise<void> };

/**
 * Pantalla siempre encendida mientras `active` (fase 5.1: en el púlpito la
 * tablet o la computadora se apagaba a mitad del sermón). El navegador suelta
 * el bloqueo al ocultarse la pestaña: se vuelve a pedir al volver. Sin
 * soporte (Safari viejo) no hace nada.
 */
export function useWakeLock(active: boolean) {
    useEffect(() => {
        const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> } };
        if (!active || !nav.wakeLock) return;
        let lock: WakeLockSentinelLike | null = null;
        let vivo = true;
        const pedir = async () => {
            try {
                const l = await nav.wakeLock!.request('screen');
                if (!vivo) {
                    void l.release();
                    return;
                }
                // Dos vueltas seguidas a la pestaña: se suelta el bloqueo anterior.
                const anterior = lock;
                lock = l;
                if (anterior && anterior !== l) void anterior.release().catch(() => undefined);
            } catch {
                /* denegado (batería baja, sin permiso): se sigue sin bloqueo */
            }
        };
        const alVolver = () => {
            if (document.visibilityState === 'visible') void pedir();
        };
        void pedir();
        document.addEventListener('visibilitychange', alVolver);
        return () => {
            vivo = false;
            document.removeEventListener('visibilitychange', alVolver);
            void lock?.release().catch(() => undefined);
        };
    }, [active]);
}
