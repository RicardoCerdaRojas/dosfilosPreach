import { describe, expect, it } from 'vitest';
import {
    DIAS_DE_GRACIA,
    DIAS_DE_PRUEBA,
    PLAN_DE_PRUEBA,
    PLAN_ESENCIAL,
    aFecha,
    derechoEfectivo,
    normalizarEstadoStripe,
    type CuentaParaDerecho,
} from '../derechoEfectivo';

const AHORA = new Date('2026-12-01T12:00:00Z');
const dias = (n: number) => new Date(AHORA.getTime() + n * 24 * 60 * 60 * 1000);
const stripe = (s: NonNullable<CuentaParaDerecho['subscription']>): CuentaParaDerecho =>
    ({ subscription: { id: 'sub_123', planId: 'pro', ...s } });

describe('derechoEfectivo — las cuentas que hay hoy en producción', () => {
    it('sin suscripción: acceso esencial (antes caía en Personal)', () => {
        expect(derechoEfectivo({}, AHORA)).toMatchObject({ situacion: 'esencial', planId: PLAN_ESENCIAL, motivo: 'sin-suscripcion' });
        expect(derechoEfectivo(null, AHORA).situacion).toBe('esencial');
        expect(derechoEfectivo({ subscription: null }, AHORA).situacion).toBe('esencial');
    });

    it('plan free: acceso esencial', () => {
        expect(derechoEfectivo({ subscription: { planId: 'free', status: 'active' } }, AHORA))
            .toMatchObject({ situacion: 'esencial', motivo: 'plan-gratuito' });
    });

    it('fase 1: el esencial y la prueba tienen sus propios planes', () => {
        expect(PLAN_ESENCIAL).toBe('esencial');
        expect(PLAN_DE_PRUEBA).toBe('prueba');
        expect(DIAS_DE_PRUEBA).toBe(30); // decisión D4
    });

    it('un plan sin pago (free, esencial, prueba) «activo» y sin Stripe no es cortesía', () => {
        for (const planId of ['free', 'esencial', 'prueba']) {
            expect(derechoEfectivo({ subscription: { planId, status: 'active' } }, AHORA).situacion).toBe('esencial');
        }
    });

    it('cortesía (plan pagado, activo, sin Stripe): conserva su plan', () => {
        expect(derechoEfectivo({ subscription: { planId: 'pro', status: 'active' } }, AHORA))
            .toMatchObject({ situacion: 'cortesia', planId: 'pro', motivo: 'cortesia' });
    });

    it('Pro de abril: past_due con el último fallo hace meses → esencial (antes seguía en Pro)', () => {
        const cuenta = stripe({ status: 'past_due', lastPaymentError: { attemptedAt: new Date('2026-04-07T01:11:07Z') } });
        expect(derechoEfectivo(cuenta, AHORA)).toMatchObject({ situacion: 'esencial', motivo: 'stripe-gracia-vencida' });
    });

    it('super admin: su plan (o Equipo), aunque su `sub_` no exista en Stripe', () => {
        expect(derechoEfectivo({ role: 'super_admin', subscription: { id: 'sub_inventado', planId: 'team', status: 'active' } }, AHORA))
            .toMatchObject({ situacion: 'admin', planId: 'team' });
        expect(derechoEfectivo({ role: 'super_admin' }, AHORA).planId).toBe('team');
    });
});

describe('derechoEfectivo — Stripe', () => {
    it('active y trialing: pago, hasta el fin del período', () => {
        for (const status of ['active', 'trialing']) {
            expect(derechoEfectivo(stripe({ status, currentPeriodEnd: dias(20) }), AHORA))
                .toMatchObject({ situacion: 'pago', planId: 'pro', motivo: 'stripe-vigente', hasta: dias(20) });
        }
    });

    it('el id puede venir en `stripeSubscriptionId` (registro con pago primero)', () => {
        const cuenta = { subscription: { stripeSubscriptionId: 'sub_9', planId: 'basic', status: 'active' } };
        expect(derechoEfectivo(cuenta, AHORA)).toMatchObject({ situacion: 'pago', planId: 'basic' });
    });

    it(`past_due: ${DIAS_DE_GRACIA} días de gracia desde el primer fallo; el día ${DIAS_DE_GRACIA} ya no`, () => {
        const en = (desde: Date) => derechoEfectivo(stripe({ status: 'past_due', pastDueSince: desde }), AHORA);
        expect(en(dias(-6.9))).toMatchObject({ situacion: 'pago', motivo: 'stripe-en-gracia' });
        expect(en(dias(-6.9)).hasta).toEqual(dias(0.1));
        expect(en(dias(-DIAS_DE_GRACIA))).toMatchObject({ situacion: 'esencial', motivo: 'stripe-gracia-vencida' });
        // La gracia es de SIETE días (decisión D10), escrito en número y no solo en la constante.
        expect(en(dias(-7.5)).situacion).toBe('esencial');
        expect(en(dias(-6.5)).situacion).toBe('pago');
    });

    it('past_due: `pastDueSince` manda sobre el último intento (reintentos no alargan la gracia)', () => {
        const cuenta = stripe({ status: 'past_due', pastDueSince: dias(-10), lastPaymentError: { attemptedAt: dias(-1) } });
        expect(derechoEfectivo(cuenta, AHORA).situacion).toBe('esencial');
    });

    it('past_due sin ninguna fecha: esencial (no se regala gracia sin saber desde cuándo), con su motivo', () => {
        expect(derechoEfectivo(stripe({ status: 'past_due' }), AHORA)).toMatchObject({ situacion: 'esencial', motivo: 'stripe-mora-sin-fecha' });
    });

    it('cancelada al fin del período: pago hasta ese día, después esencial', () => {
        const cuenta = (fin: Date) => stripe({ status: 'cancelled', cancelAtPeriodEnd: true, currentPeriodEnd: fin });
        expect(derechoEfectivo(cuenta(dias(3)), AHORA)).toMatchObject({ situacion: 'pago', motivo: 'cancelada-hasta-fin-de-periodo' });
        expect(derechoEfectivo(cuenta(dias(-1)), AHORA)).toMatchObject({ situacion: 'esencial', motivo: 'stripe-terminada' });
    });

    it('cancelada SIN fin de período pedido: esencial aunque el período no haya terminado', () => {
        const cuenta = stripe({ status: 'cancelled', cancelAtPeriodEnd: false, currentPeriodEnd: dias(10) });
        expect(derechoEfectivo(cuenta, AHORA)).toMatchObject({ situacion: 'esencial', motivo: 'stripe-terminada' });
    });

    it('REVISIÓN: activa con la cancelación pedida vale hasta el fin del período, aunque no llegue `deleted`', () => {
        const cuenta = (fin: Date) => stripe({ status: 'active', cancelAtPeriodEnd: true, currentPeriodEnd: fin });
        expect(derechoEfectivo(cuenta(dias(3)), AHORA)).toMatchObject({ situacion: 'pago', motivo: 'cancelada-hasta-fin-de-periodo', hasta: dias(3) });
        expect(derechoEfectivo(cuenta(dias(-1)), AHORA)).toMatchObject({ situacion: 'esencial', motivo: 'stripe-terminada' });
        expect(derechoEfectivo(cuenta(AHORA), AHORA).situacion).toBe('esencial');
    });

    it('activa SIN cancelación y con el período vencido (renovación aún sin evento): sigue en pago', () => {
        expect(derechoEfectivo(stripe({ status: 'active', currentPeriodEnd: dias(-2) }), AHORA).situacion).toBe('pago');
    });

    it('terminada (con una o dos eles, o vencida sin pagar): esencial', () => {
        for (const status of ['canceled', 'cancelled', 'incomplete_expired']) {
            expect(derechoEfectivo(stripe({ status }), AHORA).situacion).toBe('esencial');
        }
    });

    it('unpaid, incomplete, paused o un estado desconocido: esencial', () => {
        for (const status of ['unpaid', 'incomplete', 'paused', 'un_estado_nuevo', null]) {
            expect(derechoEfectivo(stripe({ status }), AHORA)).toMatchObject({ situacion: 'esencial', motivo: 'stripe-sin-pago' });
        }
    });

    it('Stripe vigente gana a una prueba vigente', () => {
        const cuenta = { ...stripe({ status: 'active', planId: 'team' }), trial: { fin: dias(10) } };
        expect(derechoEfectivo(cuenta, AHORA)).toMatchObject({ situacion: 'pago', planId: 'team' });
    });
});

describe('derechoEfectivo — prueba', () => {
    it('prueba completa vigente: Pro hasta su fin; vencida: esencial', () => {
        expect(derechoEfectivo({ trial: { fin: dias(12) } }, AHORA))
            .toMatchObject({ situacion: 'prueba', planId: PLAN_DE_PRUEBA, hasta: dias(12) });
        expect(derechoEfectivo({ trial: { fin: dias(-1) } }, AHORA))
            .toMatchObject({ situacion: 'esencial', motivo: 'prueba-vencida' });
    });

    it('la fecha puede llegar como Timestamp de Firestore', () => {
        const ts = { toDate: () => dias(5) };
        expect(derechoEfectivo({ trial: { fin: ts } }, AHORA).situacion).toBe('prueba');
    });

    it('una cortesía no baja a Pro por tener además una prueba', () => {
        const cuenta = { subscription: { planId: 'team', status: 'active' }, trial: { fin: dias(10) } };
        expect(derechoEfectivo(cuenta, AHORA)).toMatchObject({ situacion: 'cortesia', planId: 'team' });
    });

    it('prueba dada desde el panel (trialing sin Stripe): vale hasta `trialEnd`', () => {
        const cuenta = (fin: Date) => ({ subscription: { planId: 'pro', status: 'trialing', trialEnd: fin } });
        expect(derechoEfectivo(cuenta(dias(4)), AHORA)).toMatchObject({ situacion: 'prueba', planId: 'pro' });
        expect(derechoEfectivo(cuenta(dias(-4)), AHORA).situacion).toBe('esencial');
    });

    it('plan pagado sin Stripe y cancelado o moroso: esencial', () => {
        expect(derechoEfectivo({ subscription: { planId: 'pro', status: 'cancelled' } }, AHORA).situacion).toBe('esencial');
        expect(derechoEfectivo({ subscription: { planId: 'pro', status: 'past_due' } }, AHORA).situacion).toBe('esencial');
    });
});

describe('normalizarEstadoStripe y aFecha', () => {
    it('traduce los estados de Stripe a los de la app', () => {
        expect(normalizarEstadoStripe('canceled')).toBe('cancelled');
        expect(normalizarEstadoStripe('incomplete_expired')).toBe('cancelled');
        expect(normalizarEstadoStripe('trialing')).toBe('trialing');
        expect(normalizarEstadoStripe('unpaid')).toBe('unpaid');
        expect(normalizarEstadoStripe('algo_nuevo')).toBe('incomplete');
        expect(normalizarEstadoStripe(undefined)).toBe('incomplete');
    });

    it('lee Date, Timestamp, número y texto; lo inválido es null', () => {
        const d = new Date('2026-01-02T00:00:00Z');
        expect(aFecha(d)).toEqual(d);
        expect(aFecha({ toDate: () => d })).toEqual(d);
        expect(aFecha(d.getTime())).toEqual(d);
        expect(aFecha('2026-01-02T00:00:00Z')).toEqual(d);
        expect(aFecha('no es fecha')).toBeNull();
        expect(aFecha(new Date('x'))).toBeNull();
        expect(aFecha(undefined)).toBeNull();
    });
});
