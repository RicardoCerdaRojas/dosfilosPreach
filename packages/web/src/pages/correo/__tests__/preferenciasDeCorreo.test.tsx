import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/i18n', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'es' } }) }));
let capturado: string | null = null;
vi.mock('@/lib/tokenDePreferencias', () => ({ tokenDePreferencias: () => capturado }));

class EnlaceDePreferenciasInvalido extends Error {}
const leer = vi.fn();
const guardar = vi.fn();
vi.mock('@dosfilos/infrastructure', () => ({
    EnlaceDePreferenciasInvalido,
    leerPreferenciasDeCorreo: (...a: unknown[]) => leer(...a),
    guardarPreferenciasDeCorreo: (...a: unknown[]) => guardar(...a),
}));

const { PreferenciasDeCorreoPage } = await import('../PreferenciasDeCorreo');
const abrir = (url: string) => render(<MemoryRouter initialEntries={[url]}><PreferenciasDeCorreoPage /></MemoryRouter>);

describe('preferencias de correo sin sesión (fase 3)', () => {
    beforeEach(() => {
        capturado = null;
        leer.mockReset().mockResolvedValue({ novedades: true });
        guardar.mockReset().mockImplementation(async (_t: string, novedades: boolean) => ({ novedades }));
    });

    it('sin token: dice que el enlace no sirve y no llama al servidor', () => {
        abrir('/preferencias-de-correo');
        expect(screen.getByText('preferenciasDeCorreo.invalidoTitulo')).toBeTruthy();
        expect(leer).not.toHaveBeenCalled();
    });

    it('token rechazado por el servidor: el mismo aviso', async () => {
        leer.mockRejectedValue(new EnlaceDePreferenciasInvalido());
        abrir('/preferencias-de-correo?t=malo');
        expect(await screen.findByText('preferenciasDeCorreo.invalidoTitulo')).toBeTruthy();
    });

    it('otro error al leer: pide reintentar (no culpa al enlace)', async () => {
        leer.mockRejectedValue(new Error('500'));
        abrir('/preferencias-de-correo?t=bueno');
        expect(await screen.findByText('preferenciasDeCorreo.errorAlLeer')).toBeTruthy();
    });

    it('usa el token que main.tsx sacó de la URL (no queda a la vista de la analítica)', async () => {
        capturado = 'de-memoria';
        abrir('/preferencias-de-correo');
        await screen.findByRole('switch');
        expect(leer).toHaveBeenCalledWith('de-memoria');
    });

    it('no muestra la dirección; apagar las novedades y guardar', async () => {
        abrir('/preferencias-de-correo?t=bueno');
        expect(await screen.findByText('preferenciasDeCorreo.para')).toBeTruthy();
        expect(leer).toHaveBeenCalledWith('bueno');
        const boton = screen.getByRole('button', { name: 'preferenciasDeCorreo.guardar' }) as HTMLButtonElement;
        expect(boton.disabled).toBe(true); // nada cambió todavía
        fireEvent.click(screen.getByRole('switch'));
        expect(boton.disabled).toBe(false);
        fireEvent.click(boton);
        await waitFor(() => expect(guardar).toHaveBeenCalledWith('bueno', false));
        expect(await screen.findByText('preferenciasDeCorreo.guardado')).toBeTruthy();
        // Los avisos de la cuenta se explican, no se apagan.
        expect(screen.getByText('preferenciasDeCorreo.avisosTexto')).toBeTruthy();
        expect(screen.getAllByRole('switch')).toHaveLength(1);
    });

    it('si guardar falla, lo dice y deja reintentar', async () => {
        guardar.mockRejectedValue(new Error('500'));
        abrir('/preferencias-de-correo?t=bueno');
        await screen.findByRole('switch');
        fireEvent.click(screen.getByRole('switch'));
        fireEvent.click(screen.getByRole('button', { name: 'preferenciasDeCorreo.guardar' }));
        expect(await screen.findByText('preferenciasDeCorreo.error')).toBeTruthy();
        expect((screen.getByRole('button', { name: 'preferenciasDeCorreo.guardar' }) as HTMLButtonElement).disabled).toBe(false);
    });
});
