import { describe, expect, it } from 'vitest';
import { FirebaseUserProfileRepository } from '../FirebaseUserProfileRepository';

// Mapper privado, ejercido por cast como en FirebaseSeriesRepository.test.ts.
const mapear = (data: Record<string, unknown>) =>
    (new FirebaseUserProfileRepository() as unknown as { mapProfile(id: string, d: unknown): Record<string, any> })
        .mapProfile('u1', data);
const ts = (d: Date) => ({ toDate: () => d });

describe('FirebaseUserProfileRepository — lo que necesita derechoEfectivo', () => {
    it('mapea `role`, `trial.fin` y `pastDueSince`', () => {
        const fin = new Date('2026-12-31T00:00:00Z');
        const mora = new Date('2026-11-28T00:00:00Z');
        const perfil = mapear({ role: 'super_admin', trial: { fin: ts(fin), nivel: 'pro' }, subscription: { planId: 'pro', status: 'past_due', pastDueSince: ts(mora) } });
        expect(perfil.role).toBe('super_admin');
        expect(perfil.trial).toEqual({ fin, nivel: 'pro' });
        expect(perfil.subscription.pastDueSince).toEqual(mora);
    });

    it('REVISIÓN: un fallo de pago sin fecha no se fecha «ahora» (daba gracia perpetua en el navegador)', () => {
        const perfil = mapear({ subscription: { planId: 'pro', status: 'past_due', lastPaymentError: { message: 'x' } } });
        expect(perfil.subscription.lastPaymentError.attemptedAt).toBeUndefined();
    });

    it('sin prueba, `trial` queda indefinido', () => {
        expect(mapear({}).trial).toBeUndefined();
    });
});
