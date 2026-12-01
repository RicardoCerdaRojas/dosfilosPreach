import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

/**
 * Registro (relanzamiento, fase 1): siempre crea la cuenta con la prueba
 * completa, sin pasar por el pago; `?plan=` queda como plan sugerido; Google
 * también registra y lleva el idioma de la app.
 */
const registerWithTrial = vi.fn(async (_datos: Record<string, unknown>) => ({}));
const loginWithGoogle = vi.fn(async (_idioma?: string) => ({}));
const createCheckoutSession = vi.fn();

vi.mock('@/i18n', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en-US' } }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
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

beforeEach(() => { cleanup(); vi.clearAllMocks(); });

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
    });
});
