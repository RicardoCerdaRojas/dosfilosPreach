import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Revisión 2026-12-04: `retrieveChunks` llamado con solo `resourceIds`, o sin
 * ningún filtro, buscaba en los fragmentos de TODOS los usuarios y devolvía su
 * texto (el Admin SDK no pasa por las reglas). Ahora solo devuelve lo que el que
 * llama puede leer: lo suyo, lo de la plataforma y lo de la biblioteca central.
 */
type Frag = { id: string; userId: string; resourceId: string; text: string; stores?: string[] };
let fragmentos: Frag[] = [];
const roles = new Map<string, string>();

vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('../../config/appCheckOptions', () => ({ appCheckCallableOptions: () => ({}) }));
vi.mock('firebase-admin/firestore', () => {
    const consulta = () => {
        const q = {
            where: () => q,
            findNearest: () => ({
                get: async () => ({ docs: fragmentos.map((f) => ({ id: f.id, data: () => ({ ...f, _distance: 0.2, metadata: {} }) })) }),
            }),
        };
        return q;
    };
    return {
        FieldPath: { documentId: () => '__id__' },
        getFirestore: () => ({
            collection: (c: string) => ({
                ...consulta(),
                doc: (id: string) => ({ id, get: async () => ({ get: (k: string) => (c === 'users' && k === 'role' ? roles.get(id) : undefined) }) }),
            }),
            getAll: async (...refs: Array<{ id: string }>) => refs.map((r) => ({ id: r.id, exists: false, data: () => undefined })),
        }),
    };
});

process.env.GEMINI_API_KEY = 'prueba';
globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ embedding: { values: [0.1, 0.2] } }) })) as never;

const { retrieveChunks } = await import('../retrieveChunks');
const { fragmentoLegible } = await import('../fragmentoLegible');
const buscar = (uid: string, data: Record<string, unknown>) =>
    (retrieveChunks as unknown as (r: unknown) => Promise<{ chunks: Array<{ id: string }> }>)({ auth: { uid }, data: { query: 'oración', ...data } });

beforeEach(() => {
    roles.clear();
    fragmentos = [
        { id: 'mio', userId: 'pastor', resourceId: 'r1', text: 'mío' },
        { id: 'ajeno', userId: 'otro', resourceId: 'r2', text: 'ajeno' },
        { id: 'plataforma', userId: '__system__', resourceId: 'r3', text: 'JFB' },
        { id: 'central', userId: 'admin', resourceId: 'r4', text: 'core', stores: ['core'] },
    ];
});

describe('fragmentoLegible', () => {
    it('lo suyo, lo de la plataforma y lo de la biblioteca central; nunca lo de otro usuario', () => {
        expect(fragmentoLegible({ userId: 'pastor' }, 'pastor')).toBe(true);
        expect(fragmentoLegible({ userId: '__system__' }, 'pastor')).toBe(true);
        expect(fragmentoLegible({ userId: 'admin', stores: ['core'] }, 'pastor')).toBe(true);
        expect(fragmentoLegible({ userId: 'otro' }, 'pastor')).toBe(false);
        expect(fragmentoLegible({ userId: 'otro', stores: [] }, 'pastor')).toBe(false);
        expect(fragmentoLegible({}, 'pastor')).toBe(false);
    });
});

describe('retrieveChunks: solo lo que el que llama puede leer', () => {
    it('con solo resourceIds (o sin filtros) ya no devuelve fragmentos de otro usuario', async () => {
        const conIds = await buscar('pastor', { resourceIds: ['r1', 'r2', 'r3', 'r4'] });
        expect(conIds.chunks.map((c) => c.id).sort()).toEqual(['central', 'mio', 'plataforma']);
        const sinFiltros = await buscar('pastor', {});
        expect(sinFiltros.chunks.map((c) => c.id)).not.toContain('ajeno');
    });

    it('el super admin (auditoría RAG) sigue viendo todo', async () => {
        roles.set('admin', 'super_admin');
        const r = await buscar('admin', {});
        expect(r.chunks.map((c) => c.id)).toContain('ajeno');
    });

    it('pedir el userId de otro sigue rechazado', async () => {
        await expect(buscar('pastor', { userId: 'otro' })).rejects.toMatchObject({ code: 'permission-denied' });
    });
});
