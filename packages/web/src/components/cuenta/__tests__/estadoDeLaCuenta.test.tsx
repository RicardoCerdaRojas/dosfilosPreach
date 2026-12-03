import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { vistaDeCuenta } from '@dosfilos/domain';

vi.mock('@/i18n', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k} ${JSON.stringify(o)}` : k), i18n: { language: 'es' } }) }));
const { EstadoDeLaCuenta } = await import('../EstadoDeLaCuenta');
const en = (d: number) => new Date(Date.now() + d * 864e5);
const ver = (c: Record<string, unknown>) => render(<EstadoDeLaCuenta vista={vistaDeCuenta(c, new Date())} />);

describe('EstadoDeLaCuenta (fase 2)', () => {
    it('prueba: días que quedan y que elegir plan no pierde días; aviso en los últimos 7', () => {
        ver({ trial: { fin: en(20) } });
        expect(screen.getByText(/cuenta.prueba.titulo/).textContent).toContain('"count":20');
        expect(screen.getByText(/cuenta.prueba.texto/)).toBeTruthy();
        expect(screen.getByTestId('estado-de-la-cuenta').className).not.toContain('warning');
    });

    it('eligió plan en la prueba: dice cuándo llega el primer cobro', () => {
        ver({ subscription: { planId: 'pro', status: 'trialing', id: 'sub_1', trialEnd: en(9), currentPeriodEnd: en(9) } });
        expect(screen.getByText(/cuenta.pagoEnPrueba.titulo/).textContent).toContain('Pro');
    });

    it('esencial: lo que sigue y la invitación; nunca «Plan Gratuito»', () => {
        ver({});
        expect(screen.getByText('cuenta.esencial.titulo')).toBeTruthy();
        expect(screen.queryByText(/freePlan|Gratuito|Free/)).toBeNull();
    });

    it('pago al día: no agrega nada', () => {
        ver({ subscription: { planId: 'basic', status: 'active', id: 'sub_1', currentPeriodEnd: en(20) } });
        expect(screen.queryByTestId('estado-de-la-cuenta')).toBeNull();
    });
});
