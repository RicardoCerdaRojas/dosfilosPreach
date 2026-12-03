import { onRequest } from 'firebase-functions/v2/https';
import { PAGINA_DE_PREFERENCIAS, verificarFirma } from './firmaDeCorreo';
import { guardarPreferencias, leerPreferenciasPorId } from './preferenciasDeCorreo';
import { APP_URL } from '../config/urls';

/**
 * Preferencias de correo sin sesión (fase 3). Un solo punto:
 *
 *   GET  ?t=…  (navegador, Accept: text/html) → 303 a la página de preferencias:
 *        Apple Mail y algunos Outlook abren la URL de `List-Unsubscribe` en el
 *        navegador; mostrarles JSON crudo los empujaba a marcar spam.
 *   GET  ?t=…  (la página, JSON)             → { novedades }
 *   POST ?t=…  JSON { novedades: boolean }     → lo que elige en la página
 *   POST ?t=…  cualquier otro cuerpo           → baja de un clic (RFC 8058). El
 *        RFC admite `application/x-www-form-urlencoded` y `multipart/form-data`
 *        (su propio ejemplo); Cloud Functions no interpreta multipart, así que
 *        no se mira el cuerpo: un POST que no es el JSON de la página es la baja.
 *        Sin redirección y con 200, como pide el RFC.
 *
 * El token firma un id opaco (`firmaDeCorreo`), sin la dirección: sin él, 400.
 */

interface Pedido {
    method: string;
    query: Record<string, unknown>;
    body: unknown;
    get(name: string): string | undefined;
}
interface Respuesta {
    status(code: number): Respuesta;
    json(body: unknown): void;
    send(body?: unknown): void;
    set(name: string, value: string): Respuesta;
    redirect(code: number, url: string): void;
}

const esJson = (req: Pedido) => (req.get('content-type') ?? '').toLowerCase().includes('application/json');

export async function atender(req: Pedido, res: Respuesta): Promise<void> {
    res.set('Cache-Control', 'no-store');
    const id = verificarFirma(req.query.t);
    if (!id) {
        res.status(400).json({ error: 'enlace-invalido' });
        return;
    }

    if (req.method === 'GET') {
        if ((req.get('accept') ?? '').toLowerCase().includes('text/html')) {
            res.redirect(303, `${PAGINA_DE_PREFERENCIAS}?t=${encodeURIComponent(String(req.query.t))}`);
            return;
        }
        const p = await leerPreferenciasPorId(id);
        res.status(200).json({ novedades: p.novedades });
        return;
    }

    if (req.method === 'POST') {
        if (!esJson(req)) {
            await guardarPreferencias(id, { novedades: false }, 'un-clic');
            res.status(200).send('ok');
            return;
        }
        const b = req.body as { novedades?: unknown } | undefined;
        if (typeof b?.novedades !== 'boolean') {
            res.status(400).json({ error: 'pedido-invalido' });
            return;
        }
        await guardarPreferencias(id, { novedades: b.novedades }, 'pagina');
        res.status(200).json({ novedades: b.novedades });
        return;
    }

    res.status(405).json({ error: 'metodo' });
}

export const preferenciasDeCorreo = onRequest(
    {
        // El navegador solo la llama desde la app; la baja de un clic llega del
        // servidor de correo, sin origen, y CORS no la toca.
        cors: [APP_URL, 'http://localhost:5173'],
        secrets: ['CORREO_FIRMA'],
        maxInstances: 5,
    },
    async (req, res) => {
        try {
            await atender(req as unknown as Pedido, res as unknown as Respuesta);
        } catch (e) {
            console.error('[preferenciasDeCorreo]', e);
            res.status(500).json({ error: 'interno' });
        }
    },
);
