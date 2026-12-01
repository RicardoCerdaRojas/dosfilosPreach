import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

/**
 * Registro (relanzamiento, fase 1): siempre crea la cuenta con la prueba
 * completa, sin pasar por el pago; `?plan=` queda como plan sugerido; Google
 * también registra y lleva el idioma de la app.
 */
const registerWithTrial = vi.fn(async (_datos: Record<string, unknown>) => ({ id: 'u-nuevo' }));
const loginWithGoogle = vi.fn(async (_idioma?: string) => ({ user: { id: 'u-google' }, cuentaNueva: true }));
const createCheckoutSession = vi.fn();

vi.mock('@/i18n', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en-US' } }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const eventos: unknown[][] = [];
vi.mock('@/lib/analytics/track', () => ({ track: (...a: unknown[]) => { eventos.push(a); } }));
vi.mock('@dosfilos/application', () => ({ authService: { registerWithTrial, loginWithGoogle, createCheckoutSession } }));
vi.mock('@/components/auth/auth-layout', () => ({ AuthLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const { RegisterPage } = await import('../register');

function abrir(ruta: string) {
    return render(<MemoryRouter initialEntries={[ruta]}><RegisterPage /></MemoryRouter>);
}

async function llenarYEnviar() {
    fireEvent.change(screen.getByLabelText('register.displayName'), { target: { value: 'Ana Pérez' } });
    fireEvent.change(screen.getByLabelText('register.email'), { target: { value: 'ana@iglesia.org' } });
    fireEvent.change(screen.getByLabelText('register.password'), { target: { value: 'secreta1' } });
    fireEvent.change(screen.getByLabelText('register.passwordConfirm'), { target: { value: 'secreta1' } });
    fireEvent.click(screen.getByRole('button', { name: 'register.createAccount' }));
}

beforeEach(() => { cleanup(); vi.clearAllMocks(); eventos.length = 0; });

describe('RegisterPage (prueba completa)', () => {
    it('con ?plan=pro crea la cuenta en prueba y guarda Pro como sugerido; nunca abre el pago', async () => {
        abrir('/register?plan=pro');
        await llenarYEnviar();
        await waitFor(() => expect(registerWithTrial).toHaveBeenCalledTimes(1));
        expect(registerWithTrial).toHaveBeenCalledWith(expect.objectContaining({ email: 'ana@iglesia.org', locale: 'en', planSugerido: 'pro' }));
        expect(createCheckoutSession).not.toHaveBeenCalled();
    });

    it('sin plan, o con un plan que no se sugiere, igual registra (antes rebotaba a precios)', async () => {
        abrir('/register?plan=free');
        await llenarYEnviar();
        await waitFor(() => expect(registerWithTrial).toHaveBeenCalledTimes(1));
        expect(registerWithTrial.mock.calls[0]![0]).not.toHaveProperty('planSugerido');
    });

    it('Google registra con el idioma de la app', async () => {
        abrir('/register');
        fireEvent.click(screen.getByRole('button', { name: 'register.google' }));
        await waitFor(() => expect(loginWithGoogle).toHaveBeenCalledWith('en'));
        // REVISIÓN fase 4: una cuenta de Google nueva es un alta para el píxel.
        await waitFor(() => expect(eventos).toContainEqual(['register_completed', { metodo: 'google' }, { eventId: 'alta_u-google', soloNavegador: true }]));
    });

    it('fase 4: registro iniciado y completado; el completado con el id del servidor y sin espejo', async () => {
        abrir('/register?plan=pro');
        await llenarYEnviar();
        await waitFor(() => expect(eventos).toHaveLength(2));
        expect(eventos[0]).toEqual(['register_started', { metodo: 'correo', planSugerido: 'pro' }]);
        expect(eventos[1]).toEqual(['register_completed', { metodo: 'correo' }, { eventId: 'alta_u-nuevo', soloNavegador: true }]);
    });
});
