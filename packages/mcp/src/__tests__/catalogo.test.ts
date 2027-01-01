import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { firestoreFalso } from './firestoreFalso';

const gastos = vi.hoisted(() => ({ porClave: new Map<string, number>() }));
vi.mock('../../../functions/src/shared/rateLimit', () => ({
    consumeRateLimitToken: async (_db: unknown, o: { bucket: string; key: string; max: number }) => {
        const clave = `${o.bucket}:${o.key}`, n = (gastos.porClave.get(clave) ?? 0) + 1;
        gastos.porClave.set(clave, n);
        return n <= o.max;
    },
}));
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
    gastos.porClave.clear();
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

describe('permiso de leer sermones (ADR-054)', () => {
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

describe('refresco repetido: nunca dos cadenas vivas', () => {
    const lista = (t: string) => pedir(fs.db, 'GET', '/catalog/v1/sermons', { auth: t });

    it('si el sucesor ya se usó, la respuesta había llegado: repetir el viejo corta aun dentro del minuto', async () => {
        const a = await conectar(fs.db);
        const b = (await refrescar(fs.db, a.refresh_token)).cuerpo;
        const c = (await refrescar(fs.db, b.refresh_token)).cuerpo;
        expect((await refrescar(fs.db, a.refresh_token)).cuerpo).toEqual({ error: 'invalid_grant' });
        expect((await lista(c.access_token)).codigo).toBe(401);
    });

    it('repetir devuelve el mismo refresco: no importa cuál de las dos respuestas llegó', async () => {
        const a = await conectar(fs.db);
        const perdida = (await refrescar(fs.db, a.refresh_token)).cuerpo;
        const buena = (await refrescar(fs.db, a.refresh_token)).cuerpo;
        expect(buena.refresh_token).toBe(perdida.refresh_token);
        expect(buena.access_token).not.toBe(perdida.access_token);
        // Lo que guarda la base no alcanza para calcularlo.
        expect(JSON.stringify(fs.store.mcp_tokens)).not.toContain(a.refresh_token);
        expect(JSON.stringify(fs.store.mcp_tokens)).not.toContain(buena.refresh_token);
    });

    it('el margen se cuenta desde el primer uso: a los 59 s sirve, y repetir no lo alarga', async () => {
        const t0 = Date.now();
        const a = await conectar(fs.db);
        vi.useFakeTimers({ now: t0 }); await refrescar(fs.db, a.refresh_token);
        vi.setSystemTime(t0 + 59_000); expect((await refrescar(fs.db, a.refresh_token)).codigo).toBe(200);
        vi.setSystemTime(t0 + 61_000); expect((await refrescar(fs.db, a.refresh_token)).codigo).toBe(400);
    });

    it('desconectar con un refresco ya rotado (la última respuesta se perdió) también termina la conexión', async () => {
        const a = await conectar(fs.db);
        const perdida = (await refrescar(fs.db, a.refresh_token)).cuerpo;
        await pedir(fs.db, 'POST', '/oauth/revoke', { body: { token: a.refresh_token } });
        expect((await conexionesMcp(fs.db, 'yo')).conexiones).toEqual([]);
        expect((await lista(perdida.access_token)).codigo).toBe(401);
        expect((await refrescar(fs.db, perdida.refresh_token)).codigo).toBe(400);
    });

    it('en Claude, revocar un refresco no corta la conexión: sigue como estaba', async () => {
        const a = await conectar(fs.db);
        for (const t of Object.values(fs.store.mcp_tokens!)) t.clienteId = 'mcp_otrocliente';
        await pedir(fs.db, 'POST', '/oauth/revoke', { body: { token: a.refresh_token } });
        expect((await conexionesMcp(fs.db, 'yo')).conexiones).toHaveLength(1);
    });

    it('la cadena que siguió después de repetir se renueva con normalidad', async () => {
        const a = await conectar(fs.db);
        await refrescar(fs.db, a.refresh_token);
        const buena = (await refrescar(fs.db, a.refresh_token)).cuerpo;
        const siguiente = await refrescar(fs.db, buena.refresh_token);
        expect(siguiente.codigo).toBe(200);
        expect((await lista(siguiente.cuerpo.access_token)).codigo).toBe(200);
    });

    it('cuando la iglesia se desconecta, el pastor deja de verla y el margen no la revive', async () => {
        const a = await conectar(fs.db);
        const b = (await refrescar(fs.db, a.refresh_token)).cuerpo;
        for (const t of [b.access_token, b.refresh_token]) await pedir(fs.db, 'POST', '/oauth/revoke', { body: { token: t, client_id: CLIENTE } });
        expect((await conexionesMcp(fs.db, 'yo')).conexiones).toEqual([]);
        expect((await refrescar(fs.db, a.refresh_token)).cuerpo).toEqual({ error: 'invalid_grant' });
    });

    it('avisar tarde con una credencial de la conexión anterior no corta la nueva', async () => {
        const vieja = await conectar(fs.db);
        const nueva = await conectar(fs.db);
        await pedir(fs.db, 'POST', '/oauth/revoke', { body: { token: vieja.refresh_token } });
        expect((await lista(nueva.access_token)).codigo).toBe(200);
    });
});

describe('pedir la conexión', () => {
    it('agotar los pedidos de una iglesia no deja a las demás sin conectarse', async () => {
        for (let i = 0; i < 100; i++) await autorizar(fs.db, { account: 'iglesia-1' });
        expect(new URL((await autorizar(fs.db, { account: 'iglesia-1' })).destino).searchParams.get('error')).toBe('temporarily_unavailable');
        expect(solicitudDe(await autorizar(fs.db, { account: 'iglesia-2' }))).toBeTruthy();
        // Cien pedidos repartidos: el cliente es uno solo, y el tope de los demás (60) los cortaría.
        for (let i = 0; i < 100; i++) await autorizar(fs.db, { account: `otra-${i % 5}` });
        expect(solicitudDe(await autorizar(fs.db, { account: 'iglesia-3' }))).toBeTruthy();
    });

    it('hay un tope para todos los pedidos juntos', async () => {
        gastos.porClave.set(`mcp_authorize:${CLIENTE}`, 1000);
        expect(new URL((await autorizar(fs.db)).destino).searchParams.get('error')).toBe('temporarily_unavailable');
    });

    it('otra aplicación no se puede registrar con su nombre', async () => {
        for (const client_name of ['Iglesia Fiel', 'IGLESIA-FIEL app', 'Ｉglesia Fiel']) {
            const r = await pedir(fs.db, 'POST', '/oauth/register', { body: { client_name, redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] } });
            expect([r.codigo, r.cuerpo.client_name]).toEqual([201, 'Cliente MCP']);
        }
    });

    it('el nombre de la iglesia llega sin marcas invisibles', async () => {
        const s = await verSolicitudMcp(fs.db, 'yo', { solicitud: solicitudDe(await autorizar(fs.db, { account_label: ' Iglesia\u202e de\u200b <b>Prueba\n' })) });
        expect(s.cuenta).toBe('Iglesia de bPrueba');
    });

    it('las direcciones de retorno son exactas', async () => {
        for (const redirect_uri of [`${RETORNO}/`, `${RETORNO}?x=1`, RETORNO.replace('https', 'http'), 'https://otra.laiglesiafiel.com/app/preach/conectado', 'http://localhost:5173/app/preach/conectado']) {
            expect((await autorizar(fs.db, { redirect_uri })).codigo).toBe(400);
        }
        for (const scope of ['', 'sermons:read corpus:read', ['sermons:read']]) {
            expect(new URL((await autorizar(fs.db, { scope })).destino).searchParams.get('error')).toBe('invalid_scope');
        }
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

    it('el tope de lecturas es de cada conexión', async () => {
        const a = await conectar(fs.db, 'yo', 'iglesia-1'), b = await conectar(fs.db, 'yo', 'iglesia-2');
        const leer = (t: string) => pedir(fs.db, 'GET', '/catalog/v1/sermons/mio', { auth: t });
        for (let i = 0; i < 120; i++) await leer(a.access_token);
        expect((await leer(a.access_token)).codigo).toBe(429);
        expect((await leer(b.access_token)).codigo).toBe(200);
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
    it.each([
        ['un subtítulo más hondo dentro de las notas', '# T\n\nDicho.\n\n### Notas del predicador\n\na\n\n#### Familia\n\nPRIVADO\n\n## Cierre'],
        ['emoji y negrita', '# T\n\nDicho.\n\n## 📝 **Notas del predicador**:\n\nPRIVADO\n\n## Cierre'],
        ['un número', '# T\n\nDicho.\n\n## 5. Notas personales\n\nPRIVADO\n\n## Cierre'],
        ['en inglés', "# T\n\nDicho.\n\n## Preacher's notes\n\nPRIVADO\n\n## Sources\n\nPRIVADO\n\n## Cierre"],
        ['espacio duro', '# T\n\nDicho.\n\n## Notas\u00a0del&nbsp;predicador\n\nPRIVADO\n\n## Cierre'],
        ['tilde descompuesta', '# T\n\nDicho.\n\n## Bibliografi\u0301a\n\nPRIVADO\n\n## Cierre'],
        ['aclaración detrás', '# T\n\nDicho.\n\n## Notas del predicador (no leer)\n\nPRIVADO\n\n## Notas personales — domingo\n\nPRIVADO\n\n## Cierre'],
        ['número romano', '# T\n\nDicho.\n\n## II. Notas del predicador\n\nPRIVADO\n\n## Cierre'],
        ['línea en negrita', '# T\n\nDicho.\n\n**Notas del predicador:**\n\nPRIVADO\n\n## Cierre'],
        ['título HTML', '# T\n\nDicho.\n\n<h2 class="x">Mis notas</h2>\n\nPRIVADO\n\n## Cierre'],
        ['nota al pie', '# T\n\nDicho[^1].\n\n[^1]: PRIVADO\n\n## Cierre'],
        ['tras un salto HTML', '# T\n\nDicho.<br>## Notas del predicador\n\nPRIVADO\n\n## Cierre'],
    ])('las notas no salen: %s', (_caso, md) => {
        expect(bloquesDelSermon(md).map(x => x.text)).toEqual(['T', 'Dicho.', 'Cierre']);
    });
    it('un comentario sin cerrar no sale', () => {
        expect(bloquesDelSermon('Dicho.\n\n<!-- PRIVADO').map(x => x.text)).toEqual(['Dicho.']);
    });
    it('una línea en negrita cualquiera se predica, y termina unas notas en negrita', () => {
        expect(bloquesDelSermon('**Idea central**\n\nDicho.\n\n**Mis notas**\n\nPRIVADO\n\n**Aplicación**\n\nHaz.').map(x => x.text)).toEqual(['Idea central', 'Dicho.', 'Aplicación', 'Haz.']);
    });
    it('un título que solo empieza como esas secciones sí se predica', () => {
        expect(bloquesDelSermon('## Fuentes: el agua viva\n\nDicho.\n\n## Notas de gracia\n\n## Civil o santo').map(x => x.text)).toEqual(['Fuentes: el agua viva', 'Dicho.', 'Notas de gracia', 'Civil o santo']);
    });
    it('la huella cambia con las palabras, no con el formato', () => {
        const h = (s: string) => huellaDelTexto(bloquesDelSermon(s));
        expect(h('Dios  es **bueno**.')).toBe(h('Dios es bueno.'));
        expect(h('Dios es bueno.')).not.toBe(h('Dios es fiel.'));
    });
});
