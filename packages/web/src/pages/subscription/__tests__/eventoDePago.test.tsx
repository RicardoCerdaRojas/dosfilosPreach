import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';

const llamadas: unknown[][] = [];
let checkoutFalla = false;
vi.mock('@/lib/analytics/track', () => ({ track: (...a: unknown[]) => { llamadas.push(a); } }));
vi.mock('@dosfilos/application', () => ({
    authService: { createCheckoutSession: async () => { if (checkoutFalla) throw new Error('caída'); return { url: '' }; } },
}));
const { useEventoDePagoCompletado, abrirCheckout } = await import('../hooks/useEventoDePagoCompletado');

const envolver = (ruta: string) => ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[ruta]}>{children}</MemoryRouter>;
const RUTA_REGRESO = '/dashboard/settings?tab=subscription&success=true&session_id=cs_9';

beforeEach(() => { llamadas.length = 0; checkoutFalla = false; sessionStorage.clear(); });

describe('el pago en el embudo (fase 4)', () => {
    it('abrir el checkout avisa el inicio cuando la sesión existe y guarda el valor del plan', async () => {
        await abrirCheckout('price_pro', { monthly: 14.99, currency: 'usd', plan: 'pro' });
        expect(llamadas).toEqual([['checkout_started', { priceId: 'price_pro', value: 14.99, currency: 'USD', plan: 'pro' }]]);
    });

    it('si la sesión no se crea, no hubo inicio de pago', async () => {
        checkoutFalla = true;
        await expect(abrirCheckout('price_pro')).rejects.toThrow();
        expect(llamadas).toHaveLength(0);
    });

    it('al volver de Stripe: el pago con su valor y el id del servidor, sin espejo; la dirección se limpia', async () => {
        await abrirCheckout('price_pro', { monthly: 14.99, currency: 'usd', plan: 'pro' });
        llamadas.length = 0;
        const { result } = renderHook(() => { useEventoDePagoCompletado(); return useLocation(); }, { wrapper: envolver(RUTA_REGRESO) });
        expect(llamadas).toEqual([['checkout_completed', { value: 14.99, currency: 'USD', plan: 'pro' }, { eventId: 'checkout_cs_9', soloNavegador: true }]]);
        expect(result.current.search).toBe('?tab=subscription');
    });

    it('REVISIÓN: una dirección armada a mano (sin pago iniciado en la pestaña) no dispara un pago', () => {
        const { result } = renderHook(() => { useEventoDePagoCompletado(); return useLocation(); }, { wrapper: envolver(RUTA_REGRESO) });
        expect(llamadas).toHaveLength(0);
        expect(result.current.search).toBe('?tab=subscription');
    });

    it('sin el regreso de Stripe no avisa nada', () => {
        renderHook(() => useEventoDePagoCompletado(), { wrapper: envolver('/dashboard/settings?tab=subscription&success=true') });
        expect(llamadas).toHaveLength(0);
    });
});
