import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const send = vi.fn();
const leerPreferencias = vi.fn();
vi.mock('../resendClient', () => ({ resend: { emails: { send: (...a: unknown[]) => send(...a) } } }));
vi.mock('../preferenciasDeCorreo', () => ({ leerPreferencias: (...a: unknown[]) => leerPreferencias(...a) }));

const { enviarCorreo, ENLACE_DE_PREFERENCIAS, REMITENTE } = await import('../enviarCorreo');
const { verificarFirma, idDePreferencias } = await import('../firmaDeCorreo');

const base = { para: 'Pastor@Iglesia.org', asunto: 'Asunto', html: `<a href="${ENLACE_DE_PREFERENCIAS}">pie</a>` };

describe('enviarCorreo: el único envío (fase 3)', () => {
    beforeEach(() => {
        process.env.CORREO_FIRMA = 'k'.repeat(48);
        send.mockReset().mockResolvedValue({ data: { id: 'em_1' }, error: null });
        leerPreferencias.mockReset().mockResolvedValue({ novedades: true });
    });
    afterEach(() => { delete process.env.CORREO_FIRMA; });

    it('pone la baja de un clic en las cabeceras y el enlace firmado en el pie', async () => {
        const r = await enviarCorreo({ ...base, tipo: 'aviso' });
        expect(r).toEqual({ enviado: true, id: 'em_1' });
        const arg = send.mock.calls[0]![0];
        expect(arg.from).toBe(REMITENTE);
        expect(arg.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
        const baja = /^<(.+)>$/.exec(arg.headers['List-Unsubscribe'])![1]!;
        expect(verificarFirma(new URL(baja).searchParams.get('t'))).toBe(idDePreferencias('pastor@iglesia.org'));
        expect(arg.html).not.toContain(ENLACE_DE_PREFERENCIAS);
        const pie = /href="([^"]+)"/.exec(arg.html)![1]!;
        expect(verificarFirma(new URL(pie).searchParams.get('t'))).toBe(idDePreferencias('pastor@iglesia.org'));
    });

    it('una novedad a quien se dio de baja no sale', async () => {
        leerPreferencias.mockResolvedValue({ novedades: false });
        expect(await enviarCorreo({ ...base, tipo: 'novedades' })).toEqual({ enviado: false, motivo: 'baja' });
        expect(send).not.toHaveBeenCalled();
    });

    it('un aviso de la cuenta sale aunque se haya dado de baja de las novedades (ni se consulta)', async () => {
        leerPreferencias.mockResolvedValue({ novedades: false });
        expect((await enviarCorreo({ ...base, tipo: 'aviso' })).enviado).toBe(true);
        expect(leerPreferencias).not.toHaveBeenCalled();
    });

    it('un error de Resend LANZA (el SDK lo devuelve sin lanzar)', async () => {
        send.mockResolvedValue({ data: null, error: { message: 'domain not verified' } });
        await expect(enviarCorreo({ ...base, tipo: 'aviso' })).rejects.toThrow('domain not verified');
    });

    it('remitente y respuesta propios (el correo del fundador)', async () => {
        await enviarCorreo({ ...base, tipo: 'novedades', de: 'Ricardo <ricardo@dosfilos.com>', responderA: 'ricardo@dosfilos.com' });
        expect(send.mock.calls[0]![0]).toMatchObject({ from: 'Ricardo <ricardo@dosfilos.com>', replyTo: 'ricardo@dosfilos.com' });
    });

    it('la clave de idempotencia llega a Resend (un reintento no duplica)', async () => {
        await enviarCorreo({ ...base, tipo: 'aviso', idempotencia: 'ciclo_u_dia2' });
        expect(send.mock.calls[0]![1]).toEqual({ idempotencyKey: 'ciclo_u_dia2' });
    });

    it('REVISIÓN: sin el secreto una NOVEDAD no sale (no tendría baja): lanza para que se reintente', async () => {
        delete process.env.CORREO_FIRMA;
        const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        await expect(enviarCorreo({ ...base, tipo: 'novedades' })).rejects.toThrow(/CORREO_FIRMA/);
        expect(send).not.toHaveBeenCalled();
        err.mockRestore();
    });

    it('sin el secreto un AVISO sale igual (una verificación no puede quedarse), sin cabecera de baja', async () => {
        delete process.env.CORREO_FIRMA;
        const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        expect((await enviarCorreo({ ...base, tipo: 'aviso' })).enviado).toBe(true);
        expect(send.mock.calls[0]![0].headers).toEqual({});
        expect(err).toHaveBeenCalled();
        err.mockRestore();
    });
});
