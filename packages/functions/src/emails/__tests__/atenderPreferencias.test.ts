import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-functions/v2/https', () => ({ onRequest: (_o: unknown, h: unknown) => h }));
const leerPreferenciasPorId = vi.fn();
const guardarPreferencias = vi.fn();
vi.mock('../preferenciasDeCorreo', () => ({
    leerPreferenciasPorId: (...a: unknown[]) => leerPreferenciasPorId(...a),
    guardarPreferencias: (...a: unknown[]) => guardarPreferencias(...a),
}));

const { atender } = await import('../atenderPreferencias');
const { firmarCorreo, idDePreferencias, PAGINA_DE_PREFERENCIAS } = await import('../firmaDeCorreo');

function respuesta() {
    const r = { code: 0, body: undefined as unknown, headers: {} as Record<string, string>, redirect: null as null | [number, string] };
    const res = {
        status(c: number) { r.code = c; return res; },
        json(b: unknown) { r.body = b; },
        send(b?: unknown) { r.body = b; },
        set(n: string, v: string) { r.headers[n] = v; return res; },
        redirect(c: number, u: string) { r.redirect = [c, u]; },
    };
    return { r, res };
}
const pedido = (method: string, t: unknown, body?: unknown, cabeceras: Record<string, string> = {}) => ({
    method, query: { t }, body, get: (n: string) => cabeceras[n.toLowerCase()],
});
const JSON_ = { 'content-type': 'application/json' };

describe('preferenciasDeCorreo (sin sesión, fase 3)', () => {
    let token: string;
    let id: string;
    beforeEach(() => {
        process.env.CORREO_FIRMA = 'k'.repeat(48);
        token = firmarCorreo('pastor@iglesia.org')!;
        id = idDePreferencias('pastor@iglesia.org')!;
        leerPreferenciasPorId.mockReset().mockResolvedValue({ novedades: true });
        guardarPreferencias.mockReset().mockResolvedValue(undefined);
    });
    afterEach(() => { delete process.env.CORREO_FIRMA; });

    it('sin token válido: 400 y no toca nada', async () => {
        for (const t of [undefined, '', 'basura', `${token}x`]) {
            const { r, res } = respuesta();
            await atender(pedido('POST', t, { novedades: false }, JSON_) as never, res as never);
            expect(r.code).toBe(400);
        }
        expect(guardarPreferencias).not.toHaveBeenCalled();
    });

    it('GET de la página (JSON): el estado, sin la dirección y sin caché', async () => {
        const { r, res } = respuesta();
        await atender(pedido('GET', token, undefined, { accept: 'application/json' }) as never, res as never);
        expect(r.code).toBe(200);
        expect(r.body).toEqual({ novedades: true });
        expect(leerPreferenciasPorId).toHaveBeenCalledWith(id);
        expect(r.headers['Cache-Control']).toBe('no-store');
    });

    it('REVISIÓN: un cliente que abre la baja en el navegador va a la página, no a un JSON crudo', async () => {
        const { r, res } = respuesta();
        await atender(pedido('GET', token, undefined, { accept: 'text/html,application/xhtml+xml' }) as never, res as never);
        expect(r.redirect).toEqual([303, `${PAGINA_DE_PREFERENCIAS}?t=${encodeURIComponent(token)}`]);
        expect(guardarPreferencias).not.toHaveBeenCalled();
    });

    it('la baja de un clic como formulario (RFC 8058) apaga las novedades, con 200 y sin redirección', async () => {
        const { r, res } = respuesta();
        await atender(pedido('POST', token, { 'List-Unsubscribe': 'One-Click' }, { 'content-type': 'application/x-www-form-urlencoded' }) as never, res as never);
        expect(r.code).toBe(200);
        expect(r.redirect).toBeNull();
        expect(guardarPreferencias).toHaveBeenCalledWith(id, { novedades: false }, 'un-clic');
    });

    it('REVISIÓN: también como multipart/form-data (el ejemplo del RFC; Cloud Functions no lo parsea)', async () => {
        const { r, res } = respuesta();
        await atender(pedido('POST', token, {}, { 'content-type': 'multipart/form-data; boundary=x' }) as never, res as never);
        expect(r.code).toBe(200);
        expect(guardarPreferencias).toHaveBeenCalledWith(id, { novedades: false }, 'un-clic');
    });

    it('la página guarda lo que elige el pastor, en los dos sentidos', async () => {
        for (const novedades of [false, true]) {
            const { r, res } = respuesta();
            await atender(pedido('POST', token, { novedades }, JSON_) as never, res as never);
            expect(r.code).toBe(200);
            expect(guardarPreferencias).toHaveBeenLastCalledWith(id, { novedades }, 'pagina');
        }
    });

    it('JSON sin booleano: 400; otro método: 405', async () => {
        const a = respuesta();
        await atender(pedido('POST', token, { novedades: 'no' }, JSON_) as never, a.res as never);
        expect(a.r.code).toBe(400);
        const b = respuesta();
        await atender(pedido('DELETE', token) as never, b.res as never);
        expect(b.r.code).toBe(405);
        expect(guardarPreferencias).not.toHaveBeenCalled();
    });
});
