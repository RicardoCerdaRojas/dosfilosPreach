import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

/**
 * El regalo del relanzamiento (fase 5, D5): un mes a quien está en acceso
 * esencial, con el anuncio del fundador. Una vez por cuenta, aunque se
 * confirme dos veces; nunca al admin ni a quien ya tiene prueba, pago o
 * cortesía; y si la prueba no se pudo abrir, el reclamo se suelta.
 */
const AHORA = new Date('2026-12-04T15:00:00Z');
const PASADO = { toDate: () => new Date('2026-11-01T00:00:00Z') };
const FUTURO = { toDate: () => new Date('2026-12-20T00:00:00Z') };

const usuarios = new Map<string, Record<string, unknown>>();
const reclamos = new Map<string, Record<string, unknown>>();
const borrados = new Map<string, Record<string, unknown>>();
const deshabilitados = new Set<string>();
const aperturas: Array<{ uid: string; dias: number; origen: string; opciones: unknown }> = [];
const correos: Array<Record<string, unknown>> = [];
const auditoria: Array<Record<string, unknown>> = [];
let abrirFalla = false;
let correoFalla = false;

vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('../../config/appCheckOptions', () => ({ appCheckCallableOptions: () => ({}) }));
vi.mock('../auditLog', () => ({ writeAuditLogAndWait: async (e: Record<string, unknown>) => { auditoria.push(e); } }));
vi.mock('@react-email/render', () => ({ render: async (el: React.ReactElement) => renderToStaticMarkup(el) }));
vi.mock('../../emails/enviarCorreo', () => ({
    enviarCorreo: async (c: Record<string, unknown>) => {
        if (correoFalla) throw new Error('Resend caído');
        correos.push(c);
        return { enviado: true, id: 'x' };
    },
}));
vi.mock('../abrirPrueba', () => ({
    abrirOAlargarPrueba: async (ref: { id: string }, _d: unknown, dias: number, origen: string, ahora: Date, opciones: unknown) => {
        if (abrirFalla) throw new Error('Tiene una suscripción de Stripe en «past_due». Ciérrala en Stripe y vuelve a intentar.');
        aperturas.push({ uid: ref.id, dias, origen, opciones });
        return { anterior: null, nuevoFin: new Date(ahora.getTime() + dias * 86_400_000), reabrio: true };
    },
}));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => '__ahora__' } }));

function snap(id: string, data: Record<string, unknown> | undefined) {
    return { id, exists: !!data, data: () => data, get: (k: string) => data?.[k] };
}
const coleccion = (c: string) => (c === 'users' ? usuarios : c === 'account_deletions' ? borrados : reclamos);
vi.mock('firebase-admin', () => ({
    auth: () => ({
        getUsers: async (ids: Array<{ uid: string }>) => ({ users: ids.map(({ uid }) => ({ uid, disabled: deshabilitados.has(uid) })) }),
    }),
    firestore: () => ({
        collection: (c: string) => ({
            select: () => ({
                get: async () => ({ docs: [...coleccion(c)].map(([id, d]) => snap(id, d)) }),
            }),
            doc: (id: string) => ({
                id,
                get: async () => snap(id, coleccion(c).get(id)),
                collection: () => ({ doc: () => ({ get: async () => snap('avisosDeCuenta', { zonaHoraria: 'America/Santiago' }) }) }),
                create: async (d: Record<string, unknown>) => {
                    if (reclamos.has(id)) throw new Error('ALREADY_EXISTS');
                    reclamos.set(id, d);
                },
                set: async (d: Record<string, unknown>) => { reclamos.set(id, { ...reclamos.get(id), ...d }); },
                delete: async () => { reclamos.delete(id); },
            }),
        }),
    }),
}));

vi.useFakeTimers();
vi.setSystemTime(AHORA);
const { regaloDelRelanzamiento, corresponde } = await import('../regaloDelRelanzamiento');
const llamar = (data: Record<string, unknown>, uid = 'admin') =>
    (regaloDelRelanzamiento as unknown as (r: unknown) => Promise<Record<string, unknown>>)({ auth: { uid }, data });

beforeEach(() => {
    usuarios.clear();
    reclamos.clear();
    borrados.clear();
    deshabilitados.clear();
    aperturas.length = 0;
    correos.length = 0;
    auditoria.length = 0;
    abrirFalla = false;
    correoFalla = false;
    usuarios.set('admin', { role: 'super_admin', email: 'admin@x.com' });
    usuarios.set('esencial', { email: 'pastor@x.com', displayName: 'Juan Pérez', trial: { fin: PASADO } });
    usuarios.set('sinPrueba', { email: 'otro@x.com', displayName: 'Ana' });
    usuarios.set('enPrueba', { email: 'prueba@x.com', trial: { fin: FUTURO } });
    usuarios.set('cortesia', { email: 'c@x.com', subscription: { planId: 'pro', status: 'active' } });
    usuarios.set('sinCorreo', { displayName: 'Sin correo' });
});

describe('a quién le corresponde', () => {
    it('solo a quien está en acceso esencial, con correo, y nunca al admin', () => {
        expect(corresponde(usuarios.get('esencial'), AHORA)).toBe(true);
        expect(corresponde(usuarios.get('sinPrueba'), AHORA)).toBe(true);
        expect(corresponde(usuarios.get('enPrueba'), AHORA)).toBe(false);
        expect(corresponde(usuarios.get('cortesia'), AHORA)).toBe(false);
        expect(corresponde(usuarios.get('admin'), AHORA)).toBe(false);
        expect(corresponde(usuarios.get('sinCorreo'), AHORA)).toBe(false);
        expect(corresponde({ ...usuarios.get('esencial'), status: 'disabled' }, AHORA)).toBe(false);
    });
});

describe('regaloDelRelanzamiento', () => {
    it('sin confirmar, solo lista: no abre pruebas ni manda correos', async () => {
        reclamos.set('sinPrueba', { estado: 'regalado' });
        const r = await llamar({}) as { candidatas: Array<{ uid: string }>; yaRecibieron: number };
        expect(r.candidatas.map((c) => c.uid)).toEqual(['esencial']);
        expect(r.yaRecibieron).toBe(1);
        expect(aperturas).toEqual([]);
        expect(correos).toEqual([]);
    });

    it('al confirmar abre 30 días como «regalo» y manda el anuncio del fundador como aviso', async () => {
        const r = await llamar({ confirmar: true, uids: ['esencial'] }) as { resultados: Array<Record<string, unknown>> };
        expect(r.resultados).toEqual([{ uid: 'esencial', resultado: 'regalado', fin: '2027-01-03T15:00:00.000Z', correo: 'enviado' }]);
        // Solo sin Stripe vivo: el anuncio promete que al terminar no se cobra nada.
        expect(aperturas).toEqual([{ uid: 'esencial', dias: 30, origen: 'regalo', opciones: { soloSinStripe: true } }]);
        expect(correos).toHaveLength(1);
        const c = correos[0]!;
        expect(c).toMatchObject({ para: 'pastor@x.com', tipo: 'aviso', responderA: 'ricardo@dosfilos.com', idempotencia: 'regalo_esencial' });
        expect(String(c.de)).toMatch(/Ricardo Cerda/);
        expect(c.asunto).toBe('Preach cambió mucho. Te regalo un mes para verlo');
        const html = String(c.html);
        expect(html).toContain('Hola, Juan:');
        expect(html).toContain('hasta el 3 de enero');
        expect(html).toContain('utm_campaign=relanzamiento_regalo');
        expect(html).not.toMatch(/\bIA\b/);
        expect(reclamos.get('esencial')).toMatchObject({ estado: 'regalado', correo: 'enviado' });
        expect(auditoria).toEqual([expect.objectContaining({ action: 'user.extend_trial', targetUid: 'esencial', details: expect.objectContaining({ reason: 'Regalo del relanzamiento (D5)' }) })]);
    });

    it('una vez por cuenta: confirmar dos veces no regala dos veces', async () => {
        await llamar({ confirmar: true, uids: ['esencial'] });
        // La cuenta ya está en prueba; aun si la regla no lo viera, el reclamo lo impide.
        usuarios.set('esencial', { ...usuarios.get('esencial'), trial: { fin: PASADO } });
        const r = await llamar({ confirmar: true, uids: ['esencial', 'esencial'] }) as { resultados: Array<{ resultado: string }> };
        expect(r.resultados.map((x) => x.resultado)).toEqual(['ya-recibio']);
        expect(aperturas).toHaveLength(1);
        expect(correos).toHaveLength(1);
    });

    it('vuelve a revisar al confirmar: quien ya no está en esencial no recibe nada', async () => {
        const r = await llamar({ confirmar: true, uids: ['enPrueba', 'cortesia', 'admin', 'noExiste'] }) as { resultados: Array<{ resultado: string }> };
        expect(r.resultados.map((x) => x.resultado)).toEqual(['no-corresponde', 'no-corresponde', 'no-corresponde', 'no-corresponde']);
        expect(reclamos.size).toBe(0);
        expect(aperturas).toEqual([]);
    });

    it('nunca a quien pidió borrar su cuenta ni a quien tiene el acceso deshabilitado', async () => {
        borrados.set('esencial', { status: 'pending' });
        deshabilitados.add('sinPrueba');
        const lista = await llamar({}) as { candidatas: Array<{ uid: string }> };
        expect(lista.candidatas).toEqual([]);
        const r = await llamar({ confirmar: true, uids: ['esencial', 'sinPrueba'] }) as { resultados: Array<{ resultado: string }> };
        expect(r.resultados.map((x) => x.resultado)).toEqual(['no-corresponde', 'no-corresponde']);
        expect(aperturas).toEqual([]);
        expect(correos).toEqual([]);
        // Un pedido cancelado ya no cuenta.
        borrados.set('esencial', { status: 'cancelled' });
        deshabilitados.clear();
        const otra = await llamar({}) as { candidatas: Array<{ uid: string }> };
        expect(otra.candidatas.map((c) => c.uid).sort()).toEqual(['esencial', 'sinPrueba']);
    });

    it('si la prueba no se pudo abrir, suelta el reclamo y no manda el anuncio', async () => {
        abrirFalla = true;
        const r = await llamar({ confirmar: true, uids: ['esencial'] }) as { resultados: Array<Record<string, unknown>> };
        expect(r.resultados[0]).toMatchObject({ resultado: 'error', detalle: expect.stringMatching(/past_due/) });
        expect(reclamos.has('esencial')).toBe(false);
        expect(correos).toEqual([]);
    });

    it('si el correo falla, el mes ya quedó abierto y el panel lo sabe', async () => {
        correoFalla = true;
        const r = await llamar({ confirmar: true, uids: ['esencial'] }) as { resultados: Array<Record<string, unknown>> };
        expect(r.resultados[0]).toMatchObject({ resultado: 'regalado', correo: 'fallo' });
        expect(reclamos.get('esencial')).toMatchObject({ estado: 'regalado', correo: 'fallo' });
    });

    it('solo el super admin, y con una lista válida', async () => {
        await expect(llamar({}, 'esencial')).rejects.toMatchObject({ code: 'permission-denied' });
        await expect(llamar({ confirmar: true, uids: [] })).rejects.toMatchObject({ code: 'invalid-argument' });
        await expect(llamar({ confirmar: true, uids: 'esencial' })).rejects.toMatchObject({ code: 'invalid-argument' });
        await expect(llamar({ confirmar: true, uids: Array.from({ length: 51 }, (_, i) => `u${i}`) })).rejects.toMatchObject({ code: 'invalid-argument' });
    });
});
