import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { track } from '@/lib/analytics/track';

/**
 * Al volver de Stripe (`?success=true&session_id=…`), el navegador avisa el
 * pago a GA4 y al píxel con el MISMO id que el servidor (`checkout_<sesión>`,
 * webhook): Meta cuenta una sola compra. El servidor ya lo guardó en
 * `funnel_events`, así que no se espeja. Después se limpian los parámetros:
 * recargar la página no lo vuelve a contar.
 */
export function useEventoDePagoCompletado(): void {
    const [params, setParams] = useSearchParams();
    useEffect(() => {
        const sesion = params.get('session_id');
        if (params.get('success') !== 'true' || !sesion) return;
        track('checkout_completed', {}, { eventId: `checkout_${sesion}`, soloNavegador: true });
        const limpios = new URLSearchParams(params);
        limpios.delete('success');
        limpios.delete('session_id');
        setParams(limpios, { replace: true });
        // Solo al montar: es el regreso de Stripe.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
}
