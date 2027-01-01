import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { firestoreFalso } from './firestoreFalso';

vi.mock('../../../functions/src/shared/rateLimit', () => ({ consumeRateLimitToken: async () => true }));
vi.mock('../../../functions/src/library/consulta/recuperarFragmentos', () => ({ buscarPertinentes: async () => ({ reordenado: true, fragmentos: [] }) }));
const { manejar } = await import('../servidor');
const { resolverSolicitudMcp, verSolicitudMcp, conexionesMcp, revocarConexionMcp } = await import('../consentimiento');
const { bloquesDelSermon, huellaDelTexto } = await import('../catalogo/sermones');

const ORIGEN = 'https://app.preach.dosfilos.com';
const RETORNO = 'https://laiglesiafiel.com/app/preach/conectado';
const CLIENTE = 'mcp_iglesiafiel';
const verifier = 'v'.repeat(50);
const challenge = createHash('sha256').update(verifier).digest('base64url');

async function pedir(db: unknown, method: string, path: string, o: { body?: unknown; query?: Record<string, unknown>; auth?: string } = {}) {
    const r: any = { codigo: 200, cuerpo: undefined, destino: null };
    Object.assign(r, {
        status: (c: number) => { r.codigo = c; return r; }, set: () => r, json: (b: unknown) => { r.cuerpo = b; }, send: (b?: unknown) => { r.cuerpo = b; },
        redirect: (c: number, u: string) => { r.codigo = c; r.destino = u; },
    });
    const cab: Record<string, string> = o.auth ? { authorization: `Bearer ${o.auth}` } : {};
    await manejar({ method, path, body: o.body ?? {}, query: o.query ?? {}, ip: '1.2.3.4', get: k => cab[k.toLowerCase()] }, r,
        { db: db as never, origenDeConsentimiento: ORIGEN, origenPublico: ORIGEN, geminiKey: null });
    return r;
}
const autorizar = (db: unknown, query: Record<string, unknown> = {}) => pedir(db, 'GET', '/oauth/authorize', { query: {
    response_type: 'code', client_id: CLIENTE, redirect_uri: RETORNO, code_challenge: challenge, code_challenge_method: 'S256',
    state: 's', scope: 'sermons:read', account: 'iglesia-1', account_label: 'Iglesia de Prueba', ...query,
} });
const solicitudDe = (r: any) => new URL(r.destino).searchParams.get('solicitud')!;
async function conectar(db: any, uid = 'yo', cuenta = 'iglesia-1') {
    const { destino } = await resolverSolicitudMcp(db, uid, { solicitud: solicitudDe(await autorizar(db, { account: cuenta })), aprobar: true });
    const code = new URL(destino).searchParams.get('code')!;
    return (await pedir(db, 'POST', '/oauth/token', { body: { grant_type: 'authorization_code', code, code_verifier: verifier, client_id: CLIENTE, redirect_uri: RETORNO } })).cuerpo as { access_token: string; refresh_token: string };
}
const refrescar = (db: any, t: string) => pedir(db, 'POST', '/oauth/token', { body: { grant_type: 'refresh_token', refresh_token: t, client_id: CLIENTE } });

const sermon = (userId: string, over: object = {}) => ({
    userId, status: 'published', title: 'Un título', content: '# Uno\n\nTexto **fuerte** del sermón.', bibleReferences: ['Jonás 3'],
    publishedAt: new Date('2026-12-01T15:00:00Z'), ...over,
});
let fs: ReturnType<typeof firestoreFalso>;
beforeEach(() => {
    vi.useRealTimers();
    fs = firestoreFalso({
        users: { yo: { displayName: 'Pr. Ejemplo' } },
        series: { j: { userId: 'yo', title: 'Jonás' } },
        sermons: {
            mio: sermon('yo', { seriesId: 'j', scheduledDate: new Date('2026-12-06T00:00:00Z'), exegesis: 'SECRETO', wizardProgress: { exegesis: 'SECRETO' } }),
            predicado: sermon('yo', { publishedAt: new Date('2026-12-10T15:00:00Z'), preachingHistory: [{ date: new Date('2026-12-14T01:00:00Z'), location: 'SECRETO' }] }),
            borrador: sermon('yo', { status: 'draft' }),
            ajeno: sermon('otro'),
        },
    });
});

describe('permiso de leer sermones (ADR-048)', () => {
    it('solo Iglesia Fiel lo puede pedir, y solo ese', async () => {
        expect(new URL((await autorizar(fs.db, { scope: 'corpus:read' })).destino).searchParams.get('error')).toBe('invalid_scope');
        const reg = await pedir(fs.db, 'POST', '/oauth/register', { body: { client_name: 'Iglesia Fiel', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] } });
        const otro = await autorizar(fs.db, { client_id: reg.cuerpo.client_id, redirect_uri: 'https://claude.ai/api/mcp/auth_callback' });
        expect(new URL(otro.destino).searchParams.get('error')).toBe('invalid_scope');
        expect((await autorizar(fs.db, { redirect_uri: 'https://laiglesiafiel.com.evil.example/app/preach/conectado' })).codigo).toBe(400);
    });

    it('antes de aceptar se ve qué iglesia lo pide', async () => {
        const s = await verSolicitudMcp(fs.db, 'yo', { solicitud: solicitudDe(await autorizar(fs.db)) });
        expect(s).toMatchObject({ cliente: 'Iglesia Fiel', destino: 'laiglesiafiel.com', alcances: ['sermons:read'], cuenta: 'Iglesia de Prueba' });
    });

    it('conectar una segunda iglesia no corta la primera, y se desconectan por separado', async () => {
        const a = await conectar(fs.db, 'yo', 'iglesia-1');
        const b = await conectar(fs.db, 'yo', 'iglesia-2');
        const lista = (t: string) => pedir(fs.db, 'GET', '/catalog/v1/sermons', { auth: t });
        expect((await lista(a.access_token)).codigo).toBe(200);
        const { conexiones } = await conexionesMcp(fs.db, 'yo');
        expect(conexiones).toHaveLength(2);
        await revocarConexionMcp(fs.db, 'yo', { conexion: conexiones.find(c => c.id.endsWith('iglesia-1'))!.id });
        expect((await lista(a.access_token)).codigo).toBe(401);
        expect((await lista(b.access_token)).codigo).toBe(200);
    });

    it('una renovación cuya respuesta se perdió se puede repetir un minuto; después corta la conexión', async () => {
        const t = await conectar(fs.db);
        expect((await refrescar(fs.db, t.refresh_token)).codigo).toBe(200);
        const otra = await refrescar(fs.db, t.refresh_token);
        expect(otra.codigo).toBe(200);
        vi.useFakeTimers({ now: Date.now() + 61_000 });
        expect((await refrescar(fs.db, t.refresh_token)).cuerpo).toEqual({ error: 'invalid_grant' });
        expect((await pedir(fs.db, 'GET', '/catalog/v1/sermons', { auth: otra.cuerpo.access_token })).codigo).toBe(401);
    });
});

describe('catálogo de sermones', () => {
    it('da los publicados propios, con la fecha que se sabe y nada de lo interno', async () => {
        const { access_token: auth } = await conectar(fs.db);
        const r = await pedir(fs.db, 'GET', '/catalog/v1/sermons', { auth });
        expect(r.cuerpo).toMatchObject({ schemaVersion: 1, owner: { name: 'Pr. Ejemplo' }, nextCursor: null });
        expect(r.cuerpo.items.map((i: any) => i.id)).toEqual(['predicado', 'mio']);
        // Registrado el domingo 13 a las 22:00 en Chile: es el 13, no el 14.
        expect(r.cuerpo.items[0].preachedOn).toBe('2026-12-13');
        expect(r.cuerpo.items[1]).toMatchObject({ scheduledFor: '2026-12-06', series: { title: 'Jonás' }, passages: ['Jonás 3'] });
        expect(r.cuerpo.items[1].preachedOn).toBeUndefined();
        expect(JSON.stringify(r.cuerpo)).not.toMatch(/SECRETO|Texto|"yo"/);
    });

    it('un sermón ajeno, un borrador y uno que no existe responden lo mismo', async () => {
        const { access_token: auth } = await conectar(fs.db);
        for (const id of ['ajeno', 'borrador', 'nada', '..%2Fx']) {
            const r = await pedir(fs.db, 'GET', `/catalog/v1/sermons/${id}`, { auth });
            expect([r.codigo, r.cuerpo]).toEqual([404, { error: 'not_found' }]);
        }
        const mio = await pedir(fs.db, 'GET', '/catalog/v1/sermons/mio', { auth });
        expect(mio.cuerpo.blocks).toEqual([{ id: 'b0', kind: 'heading', text: 'Uno' }, { id: 'b1', kind: 'paragraph', text: 'Texto fuerte del sermón.' }]);
        expect(JSON.stringify(mio.cuerpo)).not.toContain('SECRETO');
        expect(fs.agregados.filter(a => a.coleccion === 'corpus_audit_log').length).toBeGreaterThan(0);
    });

    it('sin credencial o con la de Claude no se lee nada, y esta tampoco abre el MCP', async () => {
        expect((await pedir(fs.db, 'GET', '/catalog/v1/sermons')).codigo).toBe(401);
        const { access_token: auth } = await conectar(fs.db);
        const mcp = await pedir(fs.db, 'POST', '/mcp', { auth, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
        expect(mcp.cuerpo.result.tools).toEqual([]);
        for (const t of Object.values(fs.store.mcp_tokens!)) t.alcances = ['corpus:read'];
        expect((await pedir(fs.db, 'GET', '/catalog/v1/sermons', { auth })).codigo).toBe(403);
    });
});

describe('texto limpio', () => {
    it('quita marcas, enlaces y las secciones que no se predican', () => {
        const b = bloquesDelSermon('# Título\n\nVer [Jonás 3](#x) y la fuente [2, 5].\n\n## Notas del predicador\n\nRecordar a la familia.\n\n## Cierre\n\n* uno\n* dos\n\n<div>fin</div>\n\n## Bibliografía\n\nLibro');
        expect(b.map(x => x.text)).toEqual(['Título', 'Ver Jonás 3 y la fuente.', 'Cierre', '- uno\n- dos', 'fin']);
    });
    it('la huella cambia con las palabras, no con el formato', () => {
        const h = (s: string) => huellaDelTexto(bloquesDelSermon(s));
        expect(h('Dios  es **bueno**.')).toBe(h('Dios es bueno.'));
        expect(h('Dios es bueno.')).not.toBe(h('Dios es fiel.'));
    });
});
