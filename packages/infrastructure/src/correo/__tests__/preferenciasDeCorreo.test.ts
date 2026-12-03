import { describe, expect, it, vi } from 'vitest';
import {
    EnlaceDePreferenciasInvalido, guardarPreferenciasDeCorreo, leerPreferenciasDeCorreo, URL_DE_PREFERENCIAS,
} from '../preferenciasDeCorreo';

const respuesta = (status: number, body: unknown = {}) =>
    ({ status, ok: status >= 200 && status < 300, json: async () => body }) as Response;

describe('cliente de preferencias de correo (fase 3)', () => {
    it('lee con el token en la URL, codificado', async () => {
        const f = vi.fn().mockResolvedValue(respuesta(200, { novedades: false }));
        expect(await leerPreferenciasDeCorreo('a.b+c', f)).toEqual({ novedades: false });
        expect(f.mock.calls[0]![0]).toBe(`${URL_DE_PREFERENCIAS}?t=a.b%2Bc`);
        expect(f.mock.calls[0]![1]).toMatchObject({ method: 'GET' });
    });

    it('guarda con POST JSON', async () => {
        const f = vi.fn().mockResolvedValue(respuesta(200, { novedades: true }));
        await guardarPreferenciasDeCorreo('t', true, f);
        expect(f.mock.calls[0]![1]).toMatchObject({ method: 'POST', body: JSON.stringify({ novedades: true }) });
    });

    it('400 es un enlace inválido; otro error es otro error', async () => {
        await expect(leerPreferenciasDeCorreo('t', vi.fn().mockResolvedValue(respuesta(400)))).rejects.toBeInstanceOf(EnlaceDePreferenciasInvalido);
        await expect(leerPreferenciasDeCorreo('t', vi.fn().mockResolvedValue(respuesta(500)))).rejects.not.toBeInstanceOf(EnlaceDePreferenciasInvalido);
    });
});
