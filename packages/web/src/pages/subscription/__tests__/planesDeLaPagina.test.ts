import { describe, it, expect } from 'vitest';
import { vistaDeCuenta } from '@dosfilos/domain';
import { ordenarPlanes, situacionDePago } from '../planesDeLaPagina';

const planes = [
    { id: 'free', pricing: { monthly: 0 } }, { id: 'team', pricing: { monthly: 44.99 } },
    { id: 'basic', pricing: { monthly: 9 } }, { id: 'pro', pricing: { monthly: 14.99 } },
    { id: 'esencial', pricing: { monthly: 0 } }, { id: 'prueba', pricing: { monthly: 0 } },
];
const en = (d: number) => new Date(Date.now() + d * 864e5);

describe('Suscripción (fase 2)', () => {
    it('sin «Free» ni planes internos; el sugerido primero (o Pro), el resto por precio', () => {
        expect(ordenarPlanes(planes, 'basic').map((p) => p.id)).toEqual(['basic', 'pro', 'team']);
        expect(ordenarPlanes(planes, undefined).map((p) => p.id)).toEqual(['pro', 'basic', 'team']);
        expect(ordenarPlanes(planes, 'enterprise').map((p) => p.id)).toEqual(['pro', 'basic', 'team']);
    });

    it('«plan actual» solo con Stripe vivo o cortesía: la Pro morosa de abril no lo es', () => {
        expect(situacionDePago(vistaDeCuenta({ trial: { fin: en(5) } }, new Date()))).toEqual({ stripeVivo: false, planVigente: null });
        const morosa = vistaDeCuenta({ subscription: { planId: 'pro', status: 'past_due', id: 'sub_1', pastDueSince: en(-90) } }, new Date());
        expect(situacionDePago(morosa)).toEqual({ stripeVivo: false, planVigente: null });
        const eligioEnPrueba = vistaDeCuenta({ subscription: { planId: 'pro', status: 'trialing', id: 'sub_1', trialEnd: en(9), currentPeriodEnd: en(9) } }, new Date());
        expect(situacionDePago(eligioEnPrueba)).toEqual({ stripeVivo: true, planVigente: 'pro' });
        expect(situacionDePago(vistaDeCuenta({ subscription: { planId: 'team', status: 'active' } }, new Date()))).toEqual({ stripeVivo: false, planVigente: 'team' });
    });
});
