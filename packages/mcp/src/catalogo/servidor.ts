import type { Firestore } from 'firebase-admin/firestore';
import { consumeRateLimitToken } from '../../../functions/src/shared/rateLimit';
import { auditar } from '../auditoria';
import { validarAcceso } from '../oauth/almacen';
import { ALCANCE_SERMONES } from '../oauth/configuracion';
import type { Peticion, Respuesta } from '../servidor';
import { VERSION_DEL_CONTRATO, duenoPara, leerSermon, listarSermones } from './sermones';

/**
 * Lectura de sermones publicados (ADR-054), contrato v1:
 *
 *   GET /catalog/v1/sermons        la lista, sin texto
 *   GET /catalog/v1/sermons/{id}   el texto limpio de uno
 *
 * El usuario sale SIEMPRE de la credencial, nunca de la petición.
 */
export async function atenderCatalogo(req: Peticion, res: Respuesta, db: Firestore, ruta: string): Promise<void> {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET') { res.status(405).set('Allow', 'GET').json({ error: 'method_not_allowed' }); return; }
    const acceso = await validarAcceso(db, /^Bearer\s+(.+)$/i.exec(req.get('authorization') ?? '')?.[1]?.trim() ?? '');
    if (!acceso) { res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'invalid_token' }); return; }
    if (!acceso.alcances.includes(ALCANCE_SERMONES)) { res.status(403).json({ error: 'insufficient_scope' }); return; }
    // Por conexión: una iglesia que lee mucho no deja sin leer a la otra del mismo pastor.
    if (!(await consumeRateLimitToken(db, { bucket: 'catalogo', key: acceso.grantId, windowMs: 60 * 60 * 1000, max: 120 }))) {
        res.status(429).json({ error: 'too_many_requests' });
        return;
    }
    const anotar = (herramienta: string, args: Record<string, unknown>, ok: boolean) =>
        auditar(db, { uid: acceso.uid, clienteId: acceso.clienteId, herramienta, args, ok });

    if (ruta === '/catalog/v1/sermons') {
        const [owner, items] = await Promise.all([duenoPara(db, acceso.uid), listarSermones(db, acceso.uid)]);
        await anotar('sermones.lista', { cuantos: items.length }, true);
        res.json({ schemaVersion: VERSION_DEL_CONTRATO, owner, items, nextCursor: null });
        return;
    }
    const id = /^\/catalog\/v1\/sermons\/([A-Za-z0-9_-]{1,128})$/.exec(ruta)?.[1];
    const sermon = id ? await leerSermon(db, acceso.uid, id) : null;
    if (id) await anotar('sermones.leer', { id }, !!sermon);
    if (!sermon) { res.status(404).json({ error: 'not_found' }); return; }
    res.json(sermon);
}
