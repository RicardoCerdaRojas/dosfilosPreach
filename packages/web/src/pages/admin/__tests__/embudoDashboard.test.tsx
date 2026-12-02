import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

vi.mock('@/i18n', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k} ${JSON.stringify(o)}` : k), i18n: { language: 'es' } }) }));
const semana = (inicio: string, altas: number, activadas: number, pagaron: number) => ({
    inicio, visitas: 40, registrosIniciados: 6, altas, conPrueba: altas, activadas,
    activacion: { sermon: activadas, estudio: 0, consulta: 0 }, pagaron,
});
vi.mock('@/hooks/admin/useEmbudo', () => ({
    useEmbudo: () => ({
        data: { semanas: [semana('2026-12-07', 2, 1, 0), semana('2026-12-14', 4, 2, 1)], sinFecha: 6, generado: '2026-12-16T12:00:00Z' },
        isLoading: false, error: null, refetch: vi.fn(), isFetching: false,
    }),
}));

const { EmbudoDashboard } = await import('../EmbudoDashboard');

describe('EmbudoDashboard (fase 4)', () => {
    it('una fila por semana (la más reciente arriba) y el total, con % respecto de las altas', () => {
        render(<EmbudoDashboard />);
        const filas = screen.getAllByRole('row').slice(1);
        expect(filas).toHaveLength(3);
        const total = filas[2]!;
        expect(within(total).getByRole('rowheader').textContent).toBe('embudo.total');
        // Total: 6 altas, 3 activadas (50 %), 1 pagó (17 %).
        expect(total.textContent).toContain('3(50 %)');
        expect(total.textContent).toContain('1(17 %)');
        expect(screen.getByText(/embudo.sinFecha/)).toBeTruthy();
    });
});
