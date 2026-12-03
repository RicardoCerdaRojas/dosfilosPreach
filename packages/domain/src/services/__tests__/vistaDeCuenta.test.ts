import { describe, expect, it } from 'vitest';
import { claveDeLlegadaAlEsencial, vistaDeCuenta } from '../vistaDeCuenta';

const ahora = new Date('2026-12-10T12:00:00Z');
const en = (dias: number) => new Date(ahora.getTime() + dias * 864e5);

describe('vistaDeCuenta (relanzamiento, fase 2)', () => {
    it('prueba: días que quedan, redondeados hacia arriba; aviso desde 7', () => {
        expect(vistaDeCuenta({ trial: { fin: en(12.2) } }, ahora)).toMatchObject({ estado: 'prueba', diasRestantes: 13, enAviso: false });
        expect(vistaDeCuenta({ trial: { fin: en(7) } }, ahora)).toMatchObject({ estado: 'prueba', diasRestantes: 7, enAviso: true });
        expect(vistaDeCuenta({ trial: { fin: en(0.1) } }, ahora)).toMatchObject({ diasRestantes: 1, enAviso: true });
    });

    it('recién registrado sin verificar no es «acceso esencial»: es una prueba que no empezó', () => {
        expect(vistaDeCuenta({ pruebaPendiente: true }, ahora).estado).toBe('prueba-pendiente');
        expect(vistaDeCuenta({}, ahora).estado).toBe('esencial');
    });

    it('prueba vencida y la Pro morosa de abril: esencial, aunque `planId` diga pro', () => {
        expect(vistaDeCuenta({ trial: { fin: en(-1) } }, ahora)).toMatchObject({ estado: 'esencial', planId: 'esencial' });
        const morosa = { subscription: { planId: 'pro', status: 'past_due', id: 'sub_1', pastDueSince: en(-60) } };
        expect(vistaDeCuenta(morosa, ahora)).toMatchObject({ estado: 'esencial', planId: 'esencial' });
    });

    it('eligió plan durante la prueba: su plan, con la fecha del primer cobro', () => {
        const v = vistaDeCuenta({ trial: { fin: en(20) }, subscription: { planId: 'pro', status: 'trialing', id: 'sub_1', trialEnd: en(20), currentPeriodEnd: en(20) } }, ahora);
        expect(v).toMatchObject({ estado: 'pago-en-prueba', planId: 'pro', diasRestantes: 20 });
        expect(v.primerCobro?.getTime()).toBe(en(20).getTime());
    });

    it('pago, gracia, cancelación al fin del período y cortesía', () => {
        expect(vistaDeCuenta({ subscription: { planId: 'basic', status: 'active', id: 'sub_1', currentPeriodEnd: en(9) } }, ahora).estado).toBe('pago');
        expect(vistaDeCuenta({ subscription: { planId: 'pro', status: 'past_due', id: 'sub_1', pastDueSince: en(-2) } }, ahora)).toMatchObject({ estado: 'pago-en-gracia', enAviso: true, diasRestantes: 5 });
        expect(vistaDeCuenta({ subscription: { planId: 'pro', status: 'active', id: 'sub_1', cancelAtPeriodEnd: true, currentPeriodEnd: en(4) } }, ahora)).toMatchObject({ estado: 'cancela-al-fin', diasRestantes: 4 });
        expect(vistaDeCuenta({ subscription: { planId: 'team', status: 'active' } }, ahora)).toMatchObject({ estado: 'cortesia', planId: 'team' });
        expect(vistaDeCuenta({ role: 'super_admin' }, ahora).estado).toBe('admin');
    });
});

describe('claveDeLlegadaAlEsencial', () => {
    it('una clave por cada llegada: prueba vencida, suscripción terminada; nada fuera del esencial', () => {
        expect(claveDeLlegadaAlEsencial({ trial: { fin: new Date('2026-12-01T03:00:00Z') } }, ahora)).toBe('prueba:2026-12-01');
        expect(claveDeLlegadaAlEsencial({ subscription: { planId: 'pro', status: 'cancelled', id: 'sub_9' } }, ahora)).toBe('stripe:sub_9');
        expect(claveDeLlegadaAlEsencial({ trial: { fin: en(3) } }, ahora)).toBeNull();
        expect(claveDeLlegadaAlEsencial({ pruebaPendiente: true }, ahora)).toBeNull();
    });
});
