import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { authService } from '@dosfilos/application';
import { track } from '@/lib/analytics/track';

const CLAVE = 'dosfilos_pago_pendiente';

interface PagoPendiente { value?: number; currency: string; plan?: string }

/**
 * Abre el checkout de Stripe para un plan. Avisa `checkout_started` cuando la
 * sesión EXISTE (no antes: si falla, no hubo inicio de pago) y deja en la
 * pestaña el valor del plan, para avisar el pago con su valor al volver.
 */
export async function abrirCheckout(priceId: string, valor: { monthly?: number; currency?: string; plan?: string } = {}): Promise<void> {
    const { url } = await authService.createCheckoutSession({
        priceId,
        successUrl: `${window.location.origin}/dashboard/settings?tab=subscription&success=true&session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${window.location.origin}/dashboard/settings?tab=subscription&canceled=true`,
    });
    const pendiente: PagoPendiente = { currency: (valor.currency ?? 'USD').toUpperCase(), ...(valor.monthly ? { value: valor.monthly } : {}), ...(valor.plan ? { plan: valor.plan } : {}) };
    track('checkout_started', { priceId, ...pendiente });
    try { sessionStorage.setItem(CLAVE, JSON.stringify(pendiente)); } catch { /* sin storage: el servidor igual registra el pago */ }
    if (url) window.location.href = url;
}

/**
 * Al volver de Stripe (`?success=true&session_id=…`), el navegador avisa el
 * pago a GA4 y al píxel con el MISMO id que el servidor (`checkout_<sesión>`,
 * webhook): Meta cuenta uno. Solo si ESTA pestaña inició el pago (hay un pago
 * pendiente guardado): una dirección armada a mano no dispara nada. El
 * servidor ya lo guardó en `funnel_events`, así que no se espeja. Después se
 * limpian los parámetros: recargar no lo vuelve a contar.
 */
export function useEventoDePagoCompletado(): void {
    const [params, setParams] = useSearchParams();
    useEffect(() => {
        const sesion = params.get('session_id');
        if (params.get('success') !== 'true' || !sesion) return;
        let pendiente: PagoPendiente | null = null;
        try {
            pendiente = JSON.parse(sessionStorage.getItem(CLAVE) ?? 'null') as PagoPendiente | null;
            sessionStorage.removeItem(CLAVE);
        } catch { pendiente = null; }
        if (pendiente) track('checkout_completed', { ...pendiente }, { eventId: `checkout_${sesion}`, soloNavegador: true });
        const limpios = new URLSearchParams(params);
        limpios.delete('success');
        limpios.delete('session_id');
        setParams(limpios, { replace: true });
        // Solo al montar: es el regreso de Stripe.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
}
