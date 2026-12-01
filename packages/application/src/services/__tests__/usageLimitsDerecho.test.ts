import { describe, expect, it, vi } from 'vitest';

vi.mock('@dosfilos/infrastructure', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({}));
vi.mock('firebase/functions', () => ({}));

const { UsageLimitsService } = await import('../UsageLimitsService');

/**
 * Los límites salen del plan que da `derechoEfectivo` (relanzamiento, fase 0).
 * Antes: sin plan → 'basic' (Personal), y un cancelado conservaba su plan.
 */
const PLANES: Record<string, { id: string; limits: Record<string, number> }> = {
    free: { id: 'free', limits: { libraryDocsLimit: 0, queriesPerMonth: 50 } },
    basic: { id: 'basic', limits: { libraryDocsLimit: 15, queriesPerMonth: 500 } },
    pro: { id: 'pro', limits: { libraryDocsLimit: 50, queriesPerMonth: 2000 } },
};

function servicio(perfil: Record<string, unknown>) {
    const pedidos: string[] = [];
    const svc = new UsageLimitsService(
        { getProfile: async () => perfil } as never,
        { getById: async (id: string) => { pedidos.push(id); return PLANES[id] ?? null; } } as never,
    );
    return { svc, pedidos };
}

describe('UsageLimitsService según el derecho efectivo', () => {
    it('cuenta sin suscripción: límites del esencial, sin proyectos (antes Personal)', async () => {
        const { svc, pedidos } = servicio({ id: 'u1' });
        const r = await svc.canCreateProject('u1');
        expect(pedidos).toEqual(['free']);
        expect(r.allowed).toBe(false);
    });

    it('Pro cancelado en Stripe: baja al esencial', async () => {
        const { svc, pedidos } = servicio({ id: 'u2', subscription: { id: 'sub_2', planId: 'pro', status: 'cancelled', cancelAtPeriodEnd: false } });
        expect((await svc.canCreateProject('u2')).allowed).toBe(false);
        expect(pedidos).toEqual(['free']);
    });

    it('cortesía Pro: conserva Pro', async () => {
        const { svc, pedidos } = servicio({ id: 'u3', subscription: { planId: 'pro', status: 'active' } });
        expect((await svc.canCreateProject('u3')).allowed).toBe(true);
        expect(pedidos).toEqual(['pro']);
    });

    it('Stripe vigente: su plan', async () => {
        const { svc, pedidos } = servicio({ id: 'u4', subscription: { id: 'sub_4', planId: 'basic', status: 'trialing' } });
        expect((await svc.canCreateProject('u4')).allowed).toBe(true);
        expect(pedidos).toEqual(['basic']);
    });
});
