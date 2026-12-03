import { describe, it, expect, vi } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vistaDeCuenta } from '@dosfilos/domain';

vi.mock('@/i18n', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'es' } }) }));
let cuenta: Record<string, unknown> = { trial: { fin: new Date(Date.now() - 864e5) } };
vi.mock('@/hooks/useSubscription', () => ({ useSubscription: () => ({ vista: vistaDeCuenta(cuenta, new Date()), subscription: null }) }));
vi.mock('@/hooks/usePlans', () => ({ usePlans: () => ({ plans: [], isLoading: false }), getPlanPriceId: () => null }));
vi.mock('@/components/subscription/PlanCard', () => ({ PlanCard: () => null }));

const { avisarSiEsPausa } = await import('@dosfilos/infrastructure');
const { ProveedorDePausa, funcionDeLaEtiqueta } = await import('../FuncionPausada');
const { UpgradeRequiredModal } = await import('@/components/upgrade/UpgradeRequiredModal');

describe('función pausada (fase 2)', () => {
    it('un aviso de pausa del servidor abre el diálogo con lo que HARÍA la función', () => {
        render(<MemoryRouter><ProveedorDePausa><span>app</span></ProveedorDePausa></MemoryRouter>);
        expect(screen.queryByTestId('funcion-pausada')).toBeNull();
        act(() => { avisarSiEsPausa({ details: { code: 'funcion-pausada', feature: 'exegesis.composeVerse' } }); });
        expect(screen.getByTestId('funcion-pausada')).toBeTruthy();
        expect(screen.getByText('funcionPausada.queHaria.exegesis')).toBeTruthy();
        expect(screen.getByText('funcionPausada.titulo')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'funcionPausada.ahoraNo' }));
        expect(screen.queryByTestId('funcion-pausada')).toBeNull();
        act(() => { avisarSiEsPausa(Object.assign(new Error('x'), { name: 'CuotaAgotada' })); });
        expect(screen.getByText('funcionPausada.tituloCuota')).toBeTruthy();
    });

    it('etiquetas del servidor → función que ve el pastor', () => {
        expect(funcionDeLaEtiqueta('sermon.generateDraft')).toBe('estudio');
        expect(funcionDeLaEtiqueta('greekTutor.analyzeVerse')).toBe('analizador');
        expect(funcionDeLaEtiqueta('series.generateStructure')).toBe('series');
        expect(funcionDeLaEtiqueta('consultar')).toBe('consultar');
        expect(funcionDeLaEtiqueta(null)).toBe('asistente');
    });

    it('el modal de límites: en el esencial es una función en pausa, nunca «plan Free»', () => {
        render(<MemoryRouter><UpgradeRequiredModal open onOpenChange={() => undefined} reason="module_restricted" module="Biblioteca personal" /></MemoryRouter>);
        expect(screen.getByText('funcionPausada.queHaria.biblioteca')).toBeTruthy();
        expect(screen.queryByText(/Free/)).toBeNull();
    });

    it('el tope de consultas de un plan pagado no dice «tu trabajo sigue intacto»: dice cuándo se renueva', () => {
        cuenta = { subscription: { planId: 'pro', status: 'active', id: 'sub_1', currentPeriodEnd: new Date(Date.now() + 9 * 864e5) } };
        render(<MemoryRouter><ProveedorDePausa><span>app</span></ProveedorDePausa></MemoryRouter>);
        act(() => { avisarSiEsPausa({ details: { code: 'cuota-agotada', feature: 'facultyChat' } }); });
        expect(screen.getByText('funcionPausada.seRenueva')).toBeTruthy();
        expect(screen.getByText('funcionPausada.queHaria.tutores')).toBeTruthy();
        expect(screen.queryByText('funcionPausada.intacto')).toBeNull();
        cuenta = { trial: { fin: new Date(Date.now() - 864e5) } };
    });
});
