import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Sermon } from '@dosfilos/domain';

import {
    briefcaseVersions,
    clearOfflineData,
    listBriefcase,
    loadPublishedList,
    loadSermon,
    readBriefcase,
    readListSnapshot,
    rekeyBriefcase,
    briefcaseOrphans,
    writeBriefcase,
    writeListSnapshot,
    type BriefcaseEntry,
} from '../offlineSermons';
import type { SermonSummary } from '@/domain/models/sermon.model';

const sermon = (over: Partial<Sermon> = {}): Sermon =>
    ({
        id: 's1',
        userId: 'pastor',
        title: 'Compasión temporal',
        content: '## I. Dios prepara\n\nTexto.',
        status: 'published',
        bibleReferences: ['Jonás 4:5-11'],
        tags: [],
        createdAt: new Date('2026-10-01T10:00:00Z'),
        updatedAt: new Date('2026-10-02T10:00:00Z'),
        publishedAt: new Date('2026-10-02T10:00:00Z'),
        preachingHistory: [{ date: new Date('2026-10-04T15:00:00Z'), location: 'Central', durationMinutes: 38 }],
        isShared: false,
        authorName: 'Pastor',
        ...over,
    }) as Sermon;

const summary = (id: string): SermonSummary => ({
    id,
    title: `Sermón ${id}`,
    status: 'published',
    bibleReferences: [],
    tags: [],
    hasContent: true,
    publishedAt: new Date('2026-10-02T10:00:00Z'),
    timesPreached: 0,
});

const nunca = () => new Promise<never>(() => undefined);

beforeEach(async () => {
    await AsyncStorage.clear();
});

describe('maletín — almacenamiento', () => {
    it('lo guardado vuelve con sus fechas como fechas (JSON las convertía en texto)', async () => {
        await writeBriefcase({ sermon: sermon(), savedAt: '2026-10-03T20:00:00.000Z' });
        const leido = await readBriefcase('s1');
        expect(leido?.sermon.publishedAt).toBeInstanceOf(Date);
        expect(leido?.sermon.preachingHistory[0]!.date.getTime()).toBe(Date.parse('2026-10-04T15:00:00Z'));
    });

    it('lista sólo el maletín del usuario: una tablet compartida no muestra lo de otro', async () => {
        await writeBriefcase({ sermon: sermon({ id: 'a' }), savedAt: 'x' });
        await writeBriefcase({ sermon: sermon({ id: 'b', userId: 'otro' }), savedAt: 'x' });
        expect((await listBriefcase('pastor')).map((e) => e.sermon.id)).toEqual(['a']);
    });

    it('cerrar sesión borra el maletín y la lista guardada, y nada más', async () => {
        await writeBriefcase({ sermon: sermon(), savedAt: 'x' });
        await writeListSnapshot('pastor', [summary('a')]);
        await AsyncStorage.setItem('reader-settings-storage', '{}');
        await AsyncStorage.setItem('preach-session:s1', '{}');
        await clearOfflineData();
        expect(await AsyncStorage.getItem('preach-session:s1')).toBeNull();
        expect(await readBriefcase('s1')).toBeNull();
        expect(await readListSnapshot('pastor')).toBeNull();
        expect(await AsyncStorage.getItem('reader-settings-storage')).toBe('{}');
    });

    it('REVISIÓN: la versión de cada copia, solo de los ids pedidos y del usuario', async () => {
        await writeBriefcase({ sermon: sermon({ id: 'a', updatedAt: new Date('2026-12-01T10:00:00Z') }), savedAt: 'x' });
        await writeBriefcase({ sermon: sermon({ id: 'b', userId: 'otro' }), savedAt: 'x' });
        await writeBriefcase({ sermon: sermon({ id: 'c' }), savedAt: 'x' });
        const v = await briefcaseVersions('pastor', ['a', 'b', 'falta']);
        expect([...v.keys()]).toEqual(['a']);
        expect(v.get('a')!.toISOString()).toBe('2026-12-01T10:00:00.000Z');
    });
});

describe('loadSermon — la red con plazo, el maletín de respaldo', () => {
    afterEach(() => {
        jest.useRealTimers();
    });

    const entry: BriefcaseEntry = { sermon: sermon({ title: 'Copia del maletín' }), savedAt: '2026-10-03T20:00:00.000Z' };

    it('sin red y con copia: el sermón sale del maletín', async () => {
        const r = await loadSermon('s1', {
            fetchLive: () => Promise.reject(new Error('unavailable')),
            read: async () => entry,
            write: async () => undefined,
            deadlineMs: 6000,
        });
        expect(r).toMatchObject({ origin: 'briefcase', savedAt: entry.savedAt });
        expect(r.sermon?.title).toBe('Copia del maletín');
    });

    it('red lenta y con copia: no espera más que el plazo', async () => {
        jest.useFakeTimers();
        const pendiente = loadSermon('s1', {
            fetchLive: nunca,
            read: async () => entry,
            write: async () => undefined,
            deadlineMs: 6000,
        });
        await jest.advanceTimersByTimeAsync(6000);
        await expect(pendiente).resolves.toMatchObject({ origin: 'briefcase' });
    });

    it('PREPARAR SIN OLVIDOS: red lenta: abre con la copia y la respuesta tardía la renueva', async () => {
        jest.useFakeTimers();
        let llegar!: (v: { sermon: typeof entry.sermon; fromCache: boolean }) => void;
        const write = jest.fn(async () => undefined);
        const pendiente = loadSermon('s1', {
            fetchLive: () => new Promise((resolve) => (llegar = resolve)),
            read: async () => entry,
            write,
            deadlineMs: 3000,
        });
        await jest.advanceTimersByTimeAsync(3000);
        await expect(pendiente).resolves.toMatchObject({ origin: 'briefcase' });
        expect(write).not.toHaveBeenCalled();
        llegar({ sermon: { ...entry.sermon, title: 'Corregido en la web' }, fromCache: false });
        await jest.advanceTimersByTimeAsync(0);
        expect(write).toHaveBeenCalledWith(expect.objectContaining({ sermon: expect.objectContaining({ title: 'Corregido en la web' }) }));
    });

    it('REVISIÓN: la respuesta tardía avisa que hay red; si el pastor quitó la copia o cerró sesión, no escribe', async () => {
        jest.useFakeTimers();
        const casos = [
            { quitar: false, salir: false, escribe: true },
            { quitar: true, salir: false, escribe: false },
            { quitar: false, salir: true, escribe: false },
        ];
        for (const caso of casos) {
            let llegar!: (v: { sermon: typeof entry.sermon; fromCache: boolean }) => void;
            let guardada: BriefcaseEntry | null = entry;
            const write = jest.fn(async () => undefined);
            const onLateRenew = jest.fn();
            const pendiente = loadSermon('s1', {
                fetchLive: () => new Promise((resolve) => (llegar = resolve)),
                read: async () => guardada,
                write,
                deadlineMs: 3000,
                onLateRenew,
            });
            await jest.advanceTimersByTimeAsync(3000);
            await pendiente;
            if (caso.quitar) guardada = null;
            if (caso.salir) await clearOfflineData();
            llegar({ sermon: entry.sermon, fromCache: false });
            await jest.advanceTimersByTimeAsync(0);
            expect(write).toHaveBeenCalledTimes(caso.escribe ? 1 : 0);
            expect(onLateRenew).toHaveBeenCalledTimes(caso.escribe ? 1 : 0);
        }
    });

    it('red lenta: una respuesta tardía de la caché del SDK no renueva la copia', async () => {
        jest.useFakeTimers();
        let llegar!: (v: { sermon: typeof entry.sermon; fromCache: boolean }) => void;
        const write = jest.fn(async () => undefined);
        const pendiente = loadSermon('s1', {
            fetchLive: () => new Promise((resolve) => (llegar = resolve)),
            read: async () => entry,
            write,
            deadlineMs: 3000,
        });
        await jest.advanceTimersByTimeAsync(3000);
        await pendiente;
        llegar({ sermon: entry.sermon, fromCache: true });
        await jest.advanceTimersByTimeAsync(0);
        expect(write).not.toHaveBeenCalled();
    });

    it('con red: el sermón vivo, y la copia del maletín se renueva', async () => {
        const escrito: BriefcaseEntry[] = [];
        const vivo = sermon({ title: 'Corregido en la web' });
        const r = await loadSermon('s1', {
            fetchLive: async () => ({ sermon: vivo, fromCache: false }),
            read: async () => entry,
            write: async (e) => {
                escrito.push(e);
            },
            deadlineMs: 6000,
            now: () => new Date('2026-10-04T09:00:00Z'),
        });
        expect(r).toMatchObject({ origin: 'live' });
        expect(escrito).toEqual([{ sermon: vivo, savedAt: '2026-10-04T09:00:00.000Z' }]);
    });

    it('sin red y sin copia: el error llega a la pantalla (no un spinner eterno)', async () => {
        await expect(
            loadSermon('s1', {
                fetchLive: () => Promise.reject(new Error('unavailable')),
                read: async () => null,
                write: async () => undefined,
                deadlineMs: 6000,
            }),
        ).rejects.toThrow('unavailable');
    });
});

describe('loadPublishedList — la lista sin red', () => {
    const base = {
        writeSnapshot: async () => undefined,
        deadlineMs: 9000,
    };

    it('sin red: la última lista vista, más lo del maletín que no estaba en ella', async () => {
        const r = await loadPublishedList({
            ...base,
            fetchLive: () => Promise.reject(new Error('unavailable')),
            readSnapshot: async () => [summary('a')],
            listBriefcase: async () => [{ sermon: sermon({ id: 'nuevo' }), savedAt: 'x' }],
        });
        expect(r.origin).toBe('snapshot');
        expect(r.summaries.map((s) => s.id).sort()).toEqual(['a', 'nuevo']);
        expect(r.summaries.find((s) => s.id === 'nuevo')?.timesPreached).toBe(1);
    });

    it('app recién instalada, sin red, con sermones preparados: aparecen los del maletín', async () => {
        const r = await loadPublishedList({
            ...base,
            fetchLive: () => Promise.reject(new Error('unavailable')),
            readSnapshot: async () => null,
            listBriefcase: async () => [{ sermon: sermon(), savedAt: 'x' }],
        });
        expect(r).toMatchObject({ origin: 'briefcase' });
        expect(r.summaries).toHaveLength(1);
    });

    it('sin red y sin nada guardado: error, no una lista vacía que parece «no tienes sermones»', async () => {
        await expect(
            loadPublishedList({
                ...base,
                fetchLive: () => Promise.reject(new Error('unavailable')),
                readSnapshot: async () => null,
                listBriefcase: async () => [],
            }),
        ).rejects.toThrow('unavailable');
    });

    it('con red: la lista viva, y se guarda para la próxima vez', async () => {
        const guardadas: SermonSummary[][] = [];
        const r = await loadPublishedList({
            ...base,
            fetchLive: async () => [summary('a'), summary('b')],
            readSnapshot: async () => null,
            writeSnapshot: async (s) => {
                guardadas.push(s);
            },
            listBriefcase: async () => [],
        });
        expect(r.origin).toBe('live');
        expect(guardadas[0]!.map((s) => s.id)).toEqual(['a', 'b']);
    });
});

describe('revisión adversarial de A1', () => {
    afterEach(() => {
        jest.useRealTimers();
    });

    it('una lectura servida por la caché de Firestore no cuenta como «en vivo» ni renueva el maletín', async () => {
        const escrito: BriefcaseEntry[] = [];
        const r = await loadSermon('s1', {
            fetchLive: async () => ({ sermon: sermon(), fromCache: true }),
            read: async () => ({ sermon: sermon(), savedAt: 'x' }),
            write: async (e) => {
                escrito.push(e);
            },
            deadlineMs: 6000,
        });
        expect(r.origin).toBe('cache');
        expect(escrito).toEqual([]);
    });

    it('sin nada guardado, la lista espera a la red aunque tarde más que el plazo (función en frío)', async () => {
        jest.useFakeTimers();
        const lenta = new Promise<SermonSummary[]>((resolve) => setTimeout(() => resolve([summary('a')]), 15_000));
        const pendiente = loadPublishedList({
            fetchLive: () => lenta,
            readSnapshot: async () => null,
            writeSnapshot: async () => undefined,
            listBriefcase: async () => [],
            deadlineMs: 9000,
        });
        await jest.advanceTimersByTimeAsync(15_000);
        await expect(pendiente).resolves.toMatchObject({ origin: 'live' });
    });
});

describe('tablet al día (T1, T4)', () => {
    it('la lista guardada vuelve con la fecha de predicación y la de creación como fechas', async () => {
        const conFecha = { ...summary('a'), scheduledDate: new Date('2026-12-06T03:00:00Z'), createdAt: new Date('2026-12-01T10:00:00Z') };
        await writeListSnapshot('pastor', [conFecha]);
        const [leido] = (await readListSnapshot('pastor'))!;
        expect(leido!.scheduledDate?.getTime()).toBe(Date.parse('2026-12-06T03:00:00Z'));
        expect(leido!.createdAt).toBeInstanceOf(Date);
    });

    it('el renglón de un sermón guardado lleva su fecha de predicación (sin red, el inicio la usa)', async () => {
        await writeBriefcase({ sermon: sermon({ scheduledDate: new Date('2026-12-06T03:00:00Z') }), savedAt: 'x' });
        const { summaries } = await loadPublishedList({
            fetchLive: () => Promise.reject(new Error('sin red')),
            readSnapshot: async () => null,
            writeSnapshot: async () => undefined,
            listBriefcase: () => listBriefcase('pastor'),
            deadlineMs: 10,
        });
        expect(summaries[0]!.scheduledDate?.getTime()).toBe(Date.parse('2026-12-06T03:00:00Z'));
    });

    const copia = (id: string, over: Record<string, unknown>) => ({ sermon: sermon({ id, ...over } as Partial<Sermon>), savedAt: 'x' });

    it('huérfana: la copia borrada que apunta al borrador que quedó; las demás no', () => {
        const saved = [
            copia('copia-borrada', { sourceSermonId: 'borrador' }),
            copia('version-borrada', { versionOf: 'raiz' }),
            copia('borrador', {}),
            copia('sin-destino', { sourceSermonId: 'tampoco-esta' }),
            copia('suelto-borrado', {}),
            copia('version-viva', { versionOf: 'raiz' }),
        ];
        expect(briefcaseOrphans(saved, [summary('borrador'), summary('raiz'), summary('version-viva')])).toEqual([
            { from: 'copia-borrada', to: 'borrador' },
            { from: 'version-borrada', to: 'raiz' },
        ]);
    });

    it('guarda el sermón vivo y borra la copia; si el vivo ya estaba guardado, solo borra', async () => {
        await writeBriefcase(copia('copia-a', { sourceSermonId: 'borrador-a' }));
        await writeBriefcase(copia('copia-b', { sourceSermonId: 'borrador-b' }));
        await writeBriefcase(copia('borrador-b', {}));
        const pedidos: string[] = [];
        const movidas = await rekeyBriefcase(await listBriefcase('pastor'), [summary('borrador-a'), summary('borrador-b')], {
            fetchLive: async (id) => {
                pedidos.push(id);
                // Las copias ya no existen en el servidor; los borradores sí.
                return { sermon: id.startsWith('copia') ? null : sermon({ id, title: 'vivo' }), fromCache: false };
            },
            write: writeBriefcase,
            remove: async (id) => {
                await AsyncStorage.removeItem(`briefcase:${id}`);
            },
            now: () => new Date('2026-12-06T12:00:00Z'),
        });
        expect(movidas).toBe(2);
        expect(pedidos).toEqual(['copia-a', 'borrador-a', 'copia-b']);
        expect((await listBriefcase('pastor')).map((e) => e.sermon.id).sort()).toEqual(['borrador-a', 'borrador-b']);
        expect((await readBriefcase('borrador-a'))?.sermon.title).toBe('vivo');
    });

    it('sin el sermón del servidor (caché del SDK, falla o no existe), la copia queda', async () => {
        await writeBriefcase(copia('copia-a', { sourceSermonId: 'borrador-a' }));
        const saved = await listBriefcase('pastor');
        const vivos = [summary('borrador-a')];
        const remove = async () => {
            throw new Error('no debía borrar');
        };
        expect(await rekeyBriefcase(saved, vivos, { fetchLive: async (id) => ({ sermon: sermon({ id }), fromCache: true }), write: writeBriefcase, remove })).toBe(0);
        expect(await rekeyBriefcase(saved, vivos, { fetchLive: async () => ({ sermon: null, fromCache: false }), write: writeBriefcase, remove })).toBe(0);
        // Que la copia no esté en la caché del SDK no prueba que se borró.
        expect(await rekeyBriefcase(saved, vivos, { fetchLive: async (id) => ({ sermon: id === 'copia-a' ? null : sermon({ id }), fromCache: id === 'copia-a' }), write: writeBriefcase, remove })).toBe(0);
        expect(await rekeyBriefcase(saved, vivos, { fetchLive: () => Promise.reject(new Error('red')), write: writeBriefcase, remove })).toBe(0);
        expect(await readBriefcase('copia-a')).not.toBeNull();
        expect(await readBriefcase('borrador-a')).toBeNull();
    });

    it('REVISIÓN: una copia que sigue existiendo (archivada en la unificación o en la web) no se toca', async () => {
        await writeBriefcase(copia('archivada', { versionOf: 'raiz' }));
        const pedidos: string[] = [];
        const movidas = await rekeyBriefcase(await listBriefcase('pastor'), [summary('raiz')], {
            fetchLive: async (id) => {
                pedidos.push(id);
                return { sermon: sermon({ id, status: 'archived' }), fromCache: false };
            },
            write: writeBriefcase,
            remove: async () => {
                throw new Error('no debía borrar');
            },
        });
        expect(movidas).toBe(0);
        expect(pedidos).toEqual(['archivada']);
        expect(await readBriefcase('archivada')).not.toBeNull();
    });

    it('REVISIÓN: abierta con red antes de moverse, el servidor dice que no existe y se lee lo guardado', async () => {
        const entry = copia('copia-a', { sourceSermonId: 'borrador-a' });
        const r = await loadSermon('copia-a', {
            fetchLive: async () => ({ sermon: null, fromCache: false }),
            read: async () => entry,
            write: async () => undefined,
            deadlineMs: 1000,
        });
        expect(r.origin).toBe('briefcase');
        expect(r.sermon?.id).toBe('copia-a');
        // La caché del SDK sin el documento tampoco gana a lo guardado.
        const cache = await loadSermon('copia-a', { fetchLive: async () => ({ sermon: null, fromCache: true }), read: async () => entry, write: async () => undefined, deadlineMs: 1000 });
        expect(cache.origin).toBe('briefcase');
        // Sin copia guardada, sigue siendo «no encontrado».
        const sin = await loadSermon('x', { fetchLive: async () => ({ sermon: null, fromCache: false }), read: async () => null, write: async () => undefined, deadlineMs: 1000 });
        expect(sin.sermon).toBeNull();
    });
});
