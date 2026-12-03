import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vistaDeCuenta, type CuentaParaVista } from '@dosfilos/domain';

/**
 * Fase 2 del relanzamiento: la barra, la franja y la bienvenida dicen la
 * situación de la cuenta (de `derechoEfectivo`), nunca el `planId` suelto.
 */
vi.mock('@/i18n', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k} ${JSON.stringify(o)}` : k), i18n: { language: 'es' } }) }));

const ahora = new Date();
const en = (dias: number) => new Date(ahora.getTime() + dias * 864e5);
let cuenta: CuentaParaVista & { id: string } = { id: 'u1' };
vi.mock('@/hooks/useSubscription', () => ({
    useSubscription: () => ({ perfil: cuenta, vista: vistaDeCuenta(cuenta, new Date()), subscription: cuenta.subscription ?? null }),
}));
vi.mock('@/hooks/usePlans', () => ({
    usePlans: () => ({ plans: [{ id: 'pro', localizedName: 'Pro', pricing: { monthly: 14.99 } }, { id: 'basic', localizedName: 'Personal', pricing: { monthly: 9 } }, { id: 'free', localizedName: 'Free', pricing: { monthly: 0 } }] }),
}));
let suplantando = false;
vi.mock('@/hooks/useImpersonation', () => ({ useImpersonation: () => ({ isImpersonating: suplantando }) }));
const vistas = new Map<string, string>();
const marcar = vi.fn(async (uid: string, clave: string) => { vistas.set(uid, clave); });
vi.mock('@dosfilos/application', () => ({
    avisosDeCuentaService: { bienvenidaEsencialVista: async (uid: string) => vistas.get(uid) ?? null, marcarBienvenidaEsencial: (u: string, c: string) => marcar(u, c) },
}));

const { IndicadorDeCuenta, useEtiquetaDeCuenta } = await import('../IndicadorDeCuenta');
const { FranjaDelEsencial } = await import('../FranjaDelEsencial');
const { BienvenidaAlEsencial } = await import('../BienvenidaAlEsencial');

function Barra() {
    const v = vistaDeCuenta(cuenta, new Date());
    const e = useEtiquetaDeCuenta(v);
    return <><span data-testid="chip">{e?.corto}</span><IndicadorDeCuenta vista={v} etiqueta={e} /></>;
}
const conRouter = (n: JSX.Element) => render(<MemoryRouter>{n}</MemoryRouter>);

beforeEach(() => { vistas.clear(); marcar.mockClear(); window.sessionStorage.clear(); suplantando = false; });

describe('barra lateral', () => {
    it('prueba: «quedan N días», abre Suscripción; tono de aviso en los últimos 7', () => {
        cuenta = { id: 'u1', trial: { fin: en(12.5) } };
        conRouter(<Barra />);
        const fila = screen.getByTestId('indicador-de-cuenta');
        expect(fila.textContent).toBe('cuenta.prueba {"count":13}');
        expect(fila.getAttribute('href')).toBe('/dashboard/subscription');
        expect(fila.className).not.toContain('warning');
        cuenta = { id: 'u1', trial: { fin: en(3) } };
        conRouter(<Barra />);
        expect(screen.getAllByTestId('indicador-de-cuenta')[1]!.className).toContain('bg-warning-subtle');
    });

    it('la Pro morosa de abril ya no dice «Pro»: dice «Esencial» e invita', () => {
        cuenta = { id: 'u1', subscription: { planId: 'pro', status: 'past_due', id: 'sub_1', pastDueSince: en(-200) } };
        conRouter(<Barra />);
        expect(screen.getByTestId('chip').textContent).toBe('cuenta.cortoEsencial');
        expect(screen.getByTestId('indicador-de-cuenta').textContent).toBe('cuenta.esencial');
    });

    it('nunca «Free»: un pago al día muestra su plan y nada que avisar', () => {
        cuenta = { id: 'u1', subscription: { planId: 'basic', status: 'active', id: 'sub_1', currentPeriodEnd: en(20) } };
        conRouter(<Barra />);
        expect(screen.getByTestId('chip').textContent).toBe('Personal');
        expect(screen.queryByTestId('indicador-de-cuenta')).toBeNull();
    });
});

describe('franja del acceso esencial', () => {
    it('solo en el esencial; se cierra por sesión', () => {
        cuenta = { id: 'u1', trial: { fin: en(5) } };
        const { unmount } = conRouter(<FranjaDelEsencial />);
        expect(screen.queryByTestId('franja-esencial')).toBeNull();
        unmount();
        cuenta = { id: 'u1', trial: { fin: en(-1) } };
        const r = conRouter(<FranjaDelEsencial />);
        expect(screen.getByTestId('franja-esencial')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'franjaEsencial.cerrar' }));
        expect(screen.queryByTestId('franja-esencial')).toBeNull();
        r.unmount();
        conRouter(<FranjaDelEsencial />);
        expect(screen.queryByTestId('franja-esencial')).toBeNull();
    });

    it('recién registrado sin verificar: no ve la franja', () => {
        cuenta = { id: 'u1', pruebaPendiente: true };
        conRouter(<FranjaDelEsencial />);
        expect(screen.queryByTestId('franja-esencial')).toBeNull();
    });
});

describe('bienvenida al acceso esencial', () => {
    it('una vez por llegada: se muestra, se marca con su clave y no vuelve', async () => {
        cuenta = { id: 'u1', trial: { fin: new Date('2026-11-01T03:00:00Z') } };
        const r = conRouter(<BienvenidaAlEsencial />);
        await waitFor(() => expect(screen.getByTestId('bienvenida-esencial')).toBeTruthy());
        expect(screen.getByText('bienvenidaEsencial.tituloPrueba')).toBeTruthy();
        expect(screen.getByText(/Personal US\$9 · Pro US\$14.99/)).toBeTruthy();
        expect(screen.queryByText(/Free/)).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'bienvenidaEsencial.seguir' }));
        expect(marcar).toHaveBeenCalledWith('u1', 'prueba:2026-11-01');
        r.unmount();
        conRouter(<BienvenidaAlEsencial />);
        await new Promise((ok) => setTimeout(ok, 20));
        expect(screen.queryByTestId('bienvenida-esencial')).toBeNull();
    });

    it('no aparece en la prueba vigente', async () => {
        cuenta = { id: 'u1', trial: { fin: en(10) } };
        conRouter(<BienvenidaAlEsencial />);
        await new Promise((ok) => setTimeout(ok, 20));
        expect(screen.queryByTestId('bienvenida-esencial')).toBeNull();
    });

    it('entrando como el pastor (suplantación), no se abre ni se marca', async () => {
        suplantando = true;
        cuenta = { id: 'u1', trial: { fin: new Date('2026-11-01T03:00:00Z') } };
        conRouter(<BienvenidaAlEsencial />);
        await new Promise((ok) => setTimeout(ok, 20));
        expect(screen.queryByTestId('bienvenida-esencial')).toBeNull();
        expect(marcar).not.toHaveBeenCalled();
    });
});
