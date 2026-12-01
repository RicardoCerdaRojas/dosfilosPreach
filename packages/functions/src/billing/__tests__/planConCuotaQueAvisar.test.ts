import { describe, expect, it, vi } from 'vitest';

vi.mock('firebase-functions/v2/scheduler', () => ({ onSchedule: (_o: unknown, h: unknown) => h }));
vi.mock('firebase-admin', () => ({ firestore: () => ({}) }));
vi.mock('../../emails/resendClient', () => ({ resend: {} }));

const { planConCuotaQueAvisar } = await import('../notifyApproachingQuota');
const AHORA = new Date('2026-12-01T12:00:00Z');

describe('planConCuotaQueAvisar (aviso de cuota al 80 %)', () => {
    it('pago y cortesía: se vigila su plan', () => {
        expect(planConCuotaQueAvisar({ subscription: { id: 'sub_1', planId: 'pro', status: 'active' } }, AHORA)).toBe('pro');
        expect(planConCuotaQueAvisar({ subscription: { planId: 'basic', status: 'active' } }, AHORA)).toBe('basic');
    });

    it('esencial (sin plan, moroso vencido, cancelado) y super admin: sin aviso', () => {
        expect(planConCuotaQueAvisar({}, AHORA)).toBeNull();
        expect(planConCuotaQueAvisar({ subscription: { id: 'sub_1', planId: 'pro', status: 'past_due', pastDueSince: new Date('2026-04-07') } }, AHORA)).toBeNull();
        expect(planConCuotaQueAvisar({ subscription: { id: 'sub_1', planId: 'pro', status: 'cancelled' } }, AHORA)).toBeNull();
        expect(planConCuotaQueAvisar({ role: 'super_admin', subscription: { planId: 'team', status: 'active' } }, AHORA)).toBeNull();
    });
});
