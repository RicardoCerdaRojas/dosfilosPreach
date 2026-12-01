import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';

const llamadas: unknown[][] = [];
vi.mock('@/lib/analytics/track', () => ({ track: (...a: unknown[]) => { llamadas.push(a); } }));
const { useEventoDePagoCompletado } = await import('../hooks/useEventoDePagoCompletado');

const envolver = (ruta: string) => ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[ruta]}>{children}</MemoryRouter>;

beforeEach(() => { llamadas.length = 0; });

describe('useEventoDePagoCompletado (fase 4)', () => {
    it('al volver de Stripe avisa el pago con el id del servidor, sin espejo, y limpia la dirección', () => {
        const { result } = renderHook(() => { useEventoDePagoCompletado(); return useLocation(); },
            { wrapper: envolver('/dashboard/settings?tab=subscription&success=true&session_id=cs_9') });
        expect(llamadas).toEqual([['checkout_completed', {}, { eventId: 'checkout_cs_9', soloNavegador: true }]]);
        expect(result.current.search).toBe('?tab=subscription');
    });

    it('sin el regreso de Stripe no avisa nada', () => {
        renderHook(() => useEventoDePagoCompletado(), { wrapper: envolver('/dashboard/settings?tab=subscription&success=true') });
        renderHook(() => useEventoDePagoCompletado(), { wrapper: envolver('/dashboard/settings?tab=subscription') });
        expect(llamadas).toHaveLength(0);
    });
});
