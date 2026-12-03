import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/i18n', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => `${k}|${o?.plan}|${o?.count}` }) }));
const { SituacionBadge } = await import('../SituacionBadge');
const en = (d: number) => new Date(Date.now() + d * 864e5);

describe('SituacionBadge (fase 2)', () => {
    it('la Pro morosa de abril dice «Esencial», no «Pro»', () => {
        render(<SituacionBadge cuenta={{ subscription: { planId: 'pro', status: 'past_due', id: 'sub_1', pastDueSince: en(-200) } }} />);
        expect(screen.getByTestId('situacion-badge').textContent).toMatch(/^users\.situacion\.esencial/);
    });

    it('prueba con sus días; cortesía con su plan; recién registrado sin verificar', () => {
        const { rerender } = render(<SituacionBadge cuenta={{ trial: { fin: en(9) } }} />);
        expect(screen.getByTestId('situacion-badge').textContent).toBe('users.situacion.prueba|Prueba|9');
        rerender(<SituacionBadge cuenta={{ subscription: { planId: 'team', status: 'active' } }} />);
        expect(screen.getByTestId('situacion-badge').textContent).toBe('users.situacion.cortesia|Team|0');
        rerender(<SituacionBadge cuenta={{ pruebaPendiente: true }} />);
        expect(screen.getByTestId('situacion-badge').textContent).toMatch(/^users\.situacion\.prueba-pendiente/);
    });
});
