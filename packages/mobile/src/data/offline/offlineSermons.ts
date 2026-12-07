import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Sermon } from '@dosfilos/domain';

import type { SermonSummary } from '@/domain/models/sermon.model';
import { SESSION_PREFIX } from './preachSession';
import { REHEARSAL_PREFIX } from './rehearsals';

/**
 * El domingo sin red (A1 de la fase Púlpito premium).
 *
 * Hasta acá el maletín GUARDABA el sermón y nadie lo leía: el atril y el
 * detalle iban sólo a Firestore, y la lista sólo al callable. Con la app
 * recién abierta y sin red, el inicio decía «no tienes sermones» y el atril
 * quedaba en un spinner. El check verde prometía algo que no existía.
 *
 * La regla de ahora: se pide a la red con un PLAZO; si no contesta a tiempo o
 * falla, se usa lo guardado. El plazo importa tanto como el respaldo: en una
 * iglesia el WiFi casi nunca está caído del todo, está lento, y una pantalla
 * que espera 30 s a un servidor es tan inútil como una que falla.
 */

export const BRIEFCASE_PREFIX = 'briefcase:';
const LIST_PREFIX = 'sermon-list:';

export const briefcaseKey = (sermonId: string) => `${BRIEFCASE_PREFIX}${sermonId}`;
const listKey = (uid: string) => `${LIST_PREFIX}${uid}`;

/** Con copia en el maletín, la red tiene este tiempo para contestar. */
export const SERMON_DEADLINE_MS = 3000;
/** La lista pesa más (callable + series): un poco más de margen. */
export const LIST_DEADLINE_MS = 9000;

export interface BriefcaseEntry {
    sermon: Sermon;
    savedAt: string;
}

/**
 * De dónde salió lo que se muestra. `cache` es la caché de Firestore: el SDK
 * responde desde ella cuando no llega al servidor, así que NO es «en vivo»
 * aunque la lectura no haya fallado (revisión adversarial de A1: el aviso de
 * «sin conexión» se apagaba con una lectura servida por la caché).
 */
export type Origin = 'live' | 'cache' | 'briefcase' | 'snapshot';

export class DeadlineError extends Error {
    constructor() {
        super('deadline');
        this.name = 'DeadlineError';
    }
}

/** La promesa, o un error si no resuelve en `ms`. No la cancela: la deja correr. */
export function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new DeadlineError()), ms);
    });
    return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

// ── JSON ↔ fechas ───────────────────────────────────────────────────────────
// JSON convierte las fechas en texto. Sin revivirlas, `getTime()` revienta en
// la primera pantalla que ordena por fecha.

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const asDate = (v: unknown): Date | undefined => {
    if (v instanceof Date) return v;
    if (typeof v === 'string' && ISO.test(v)) {
        const d = new Date(v);
        return Number.isNaN(d.getTime()) ? undefined : d;
    }
    return undefined;
};

export function reviveSermon(raw: any): Sermon {
    return {
        ...raw,
        createdAt: asDate(raw.createdAt) ?? new Date(0),
        updatedAt: asDate(raw.updatedAt) ?? new Date(0),
        publishedAt: asDate(raw.publishedAt),
        scheduledDate: asDate(raw.scheduledDate),
        preachingHistory: (raw.preachingHistory ?? []).map((p: any) => ({
            ...p,
            date: asDate(p.date) ?? new Date(0),
        })),
    } as Sermon;
}

export function reviveSummary(raw: any): SermonSummary {
    return {
        ...raw,
        publishedAt: asDate(raw.publishedAt),
        updatedAt: asDate(raw.updatedAt),
        createdAt: asDate(raw.createdAt),
        scheduledDate: asDate(raw.scheduledDate),
        lastPreachedAt: asDate(raw.lastPreachedAt),
    } as SermonSummary;
}

/** El renglón de lista de un sermón guardado: lo que la lista sabe mostrar. */
export function summaryFromSermon(s: Sermon): SermonSummary {
    const history = s.preachingHistory ?? [];
    const last = history.reduce<Date | undefined>(
        (acc, p) => (!acc || p.date.getTime() > acc.getTime() ? p.date : acc),
        undefined,
    );
    return {
        id: s.id,
        title: s.title,
        status: s.status,
        bibleReferences: s.bibleReferences ?? [],
        tags: s.tags ?? [],
        seriesId: s.seriesId,
        hasContent: (s.content ?? '').trim().length > 0,
        publishedAt: s.publishedAt,
        updatedAt: s.updatedAt,
        createdAt: s.createdAt,
        scheduledDate: s.scheduledDate,
        versionOf: (s as { versionOf?: string }).versionOf,
        sourceSermonId: (s as { sourceSermonId?: string }).sourceSermonId,
        timesPreached: history.length,
        lastPreachedAt: last,
    };
}

// ── Almacenamiento ─────────────────────────────────────────────────────────

export async function readBriefcase(sermonId: string): Promise<BriefcaseEntry | null> {
    const raw = await AsyncStorage.getItem(briefcaseKey(sermonId));
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw);
        return { savedAt: parsed.savedAt, sermon: reviveSermon(parsed.sermon) };
    } catch {
        // Una entrada corrupta es como no tenerla: se re-prepara.
        return null;
    }
}

export async function writeBriefcase(entry: BriefcaseEntry): Promise<void> {
    await AsyncStorage.setItem(briefcaseKey(entry.sermon.id), JSON.stringify(entry));
}

export async function removeBriefcase(sermonId: string): Promise<void> {
    await AsyncStorage.removeItem(briefcaseKey(sermonId));
}

/** Todo lo guardado en el maletín DE ESTE usuario. */
export async function listBriefcase(uid: string): Promise<BriefcaseEntry[]> {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(BRIEFCASE_PREFIX));
    if (keys.length === 0) return [];
    const pairs = await AsyncStorage.multiGet(keys);
    const out: BriefcaseEntry[] = [];
    for (const [, raw] of pairs) {
        if (!raw) continue;
        try {
            const parsed = JSON.parse(raw);
            const sermon = reviveSermon(parsed.sermon);
            // Defensa: una tablet compartida no muestra el maletín de otro.
            if (sermon.userId === uid) out.push({ savedAt: parsed.savedAt, sermon });
        } catch {
            // ignorada: corrupta
        }
    }
    return out;
}

/**
 * La versión de cada copia guardada, solo de los ids pedidos (como mucho
 * cinco): el guardado automático no necesita leer el maletín entero.
 */
export async function briefcaseVersions(uid: string, ids: readonly string[]): Promise<Map<string, Date>> {
    const out = new Map<string, Date>();
    if (!ids.length) return out;
    const pairs = await AsyncStorage.multiGet(ids.map(briefcaseKey));
    pairs.forEach(([, raw], i) => {
        if (!raw) return;
        try {
            const parsed = JSON.parse(raw);
            if (parsed.sermon?.userId !== uid) return;
            out.set(ids[i]!, asDate(parsed.sermon.updatedAt) ?? new Date(0));
        } catch {
            // corrupta: como no tenerla
        }
    });
    return out;
}

export async function readListSnapshot(uid: string): Promise<SermonSummary[] | null> {
    const raw = await AsyncStorage.getItem(listKey(uid));
    if (!raw) return null;
    try {
        return (JSON.parse(raw) as unknown[]).map(reviveSummary);
    } catch {
        return null;
    }
}

export async function writeListSnapshot(uid: string, summaries: SermonSummary[]): Promise<void> {
    await AsyncStorage.setItem(listKey(uid), JSON.stringify(summaries));
}


/**
 * Cuántas veces se borró lo guardado (cerrar sesión). Una escritura que
 * empezó antes y termina después NO escribe: devolvería el sermón del que
 * salió (revisión adversarial de «Preparar sin olvidos»).
 */
let offlineEpoch = 0;
export const currentOfflineEpoch = () => offlineEpoch;

/** Al cerrar sesión: nada de lo guardado sobrevive al usuario que lo guardó. */
export async function clearOfflineData(): Promise<void> {
    offlineEpoch += 1;
    const keys = (await AsyncStorage.getAllKeys()).filter(
        (k) =>
            k.startsWith(BRIEFCASE_PREFIX) ||
            k.startsWith(LIST_PREFIX) ||
            k.startsWith(SESSION_PREFIX) ||
            k.startsWith(REHEARSAL_PREFIX),
    );
    if (keys.length) await AsyncStorage.multiRemove(keys);
}

// ── Lectura con respaldo ───────────────────────────────────────────────────

/** Lo que devuelve la lectura de Firestore: el sermón y si vino de su caché. */
export interface LiveSermon {
    sermon: Sermon | null;
    fromCache: boolean;
}

export interface SermonLoadDeps {
    fetchLive: (id: string) => Promise<LiveSermon>;
    read: (id: string) => Promise<BriefcaseEntry | null>;
    write: (entry: BriefcaseEntry) => Promise<void>;
    deadlineMs: number;
    now?: () => Date;
    /** La respuesta llegó tarde y renovó la copia: hay red otra vez. */
    onLateRenew?: () => void;
}

export interface SermonLoad {
    sermon: Sermon | null;
    origin: Origin;
    savedAt?: string;
}

/**
 * El sermón: de la red si contesta; si no, del maletín.
 *
 * Con copia en el maletín, la red tiene `deadlineMs` para contestar. Sin
 * copia, se espera lo que haga falta: el SDK de Firestore ya responde desde
 * su caché local cuando no hay red, y no hay otra cosa que mostrar.
 *
 * Cuando la red contesta y el sermón está en el maletín, la copia se renueva:
 * preparar una vez alcanza aunque después se corrija el texto en la web.
 */
export async function loadSermon(id: string, deps: SermonLoadDeps): Promise<SermonLoad> {
    const epoch = offlineEpoch;
    const entry = await deps.read(id).catch(() => null);
    // Sólo lo que llegó DEL SERVIDOR renueva la copia: la caché del SDK
    // no es más nueva que lo que se guardó.
    const renew = (result: LiveSermon) =>
        result.sermon && entry && !result.fromCache && offlineEpoch === epoch
            ? deps.write({ sermon: result.sermon, savedAt: (deps.now?.() ?? new Date()).toISOString() }).catch(() => undefined)
            : Promise.resolve();
    // Tarde: solo si la copia sigue ahí (el pastor pudo quitarla entretanto)
    // y nadie cerró sesión.
    const renewLate = async (result: LiveSermon) => {
        if (!result.sermon || result.fromCache) return;
        if (!(await deps.read(id).catch(() => null)) || offlineEpoch !== epoch) return;
        await renew(result);
        deps.onLateRenew?.();
    };
    const pending = deps.fetchLive(id);
    try {
        const result = await (entry ? withDeadline(pending, deps.deadlineMs) : pending);
        const { sermon: live, fromCache } = result;
        await renew(result);
        // No llegó el sermón pero está guardado: el servidor dice que ya no
        // existe (una copia que la unificación borró, antes de moverse) o la
        // caché del SDK no lo tiene. Se lee lo guardado.
        if (!live && entry) return { sermon: entry.sermon, origin: 'briefcase', savedAt: entry.savedAt };
        return { sermon: live, origin: fromCache ? 'cache' : 'live' };
    } catch (error) {
        if (entry) {
            // Red lenta (lote «Preparar sin olvidos»): se abre ya con la copia y
            // la respuesta que llegue tarde la renueva para la próxima vez.
            if (error instanceof DeadlineError) void pending.then(renewLate).catch(() => undefined);
            return { sermon: entry.sermon, origin: 'briefcase', savedAt: entry.savedAt };
        }
        throw error;
    }
}

export interface ListLoadDeps {
    fetchLive: () => Promise<SermonSummary[]>;
    readSnapshot: () => Promise<SermonSummary[] | null>;
    writeSnapshot: (summaries: SermonSummary[]) => Promise<void>;
    listBriefcase: () => Promise<BriefcaseEntry[]>;
    deadlineMs: number;
}

export interface ListLoad {
    summaries: SermonSummary[];
    origin: Origin;
}

/**
 * La lista: de la red; si no, la última que se vio, más lo que esté en el
 * maletín aunque esa lista no lo tuviera. Lo preparado SIEMPRE aparece: es la
 * promesa del check verde.
 */
export async function loadPublishedList(deps: ListLoadDeps): Promise<ListLoad> {
    // Lo guardado se lee primero (es local y rápido): sin respaldo no tiene
    // sentido cortar a la red por plazo — una función que arranca en frío y
    // tarda 10 s daría error cuando iba a contestar (revisión de A1).
    const [snapshot, saved] = await Promise.all([
        deps.readSnapshot().catch(() => null),
        deps.listBriefcase().catch(() => [] as BriefcaseEntry[]),
    ]);
    const hasBackup = !!snapshot || saved.length > 0;
    try {
        const live = await (hasBackup ? withDeadline(deps.fetchLive(), deps.deadlineMs) : deps.fetchLive());
        await deps.writeSnapshot(live).catch(() => undefined);
        return { summaries: live, origin: 'live' };
    } catch (error) {
        if (!hasBackup) throw error;
        const byId = new Map((snapshot ?? []).map((s) => [s.id, s]));
        for (const entry of saved) {
            if (!byId.has(entry.sermon.id)) byId.set(entry.sermon.id, summaryFromSermon(entry.sermon));
        }
        return { summaries: [...byId.values()], origin: snapshot ? 'snapshot' : 'briefcase' };
    }
}

// ── Copias huérfanas de la unificación ────────────────────────────────────

/**
 * Las copias del maletín cuyo sermón ya no está entre los publicados pero
 * apuntan a uno que sí. La unificación de pares (#844, 2026-11-30) dejó el
 * BORRADOR y borró la última copia publicada: lo guardado quedó con el id
 * borrado. Sin red, la lista mostraba las dos y el sermón vivo no estaba
 * guardado; con red, abrir la copia decía «no encontrado».
 */
export interface Orphan {
    from: string;
    to: string;
}

export function briefcaseOrphans(
    saved: readonly BriefcaseEntry[],
    live: readonly SermonSummary[],
): Orphan[] {
    const vivos = new Set(live.map((s) => s.id));
    const out: Orphan[] = [];
    for (const { sermon } of saved) {
        if (vivos.has(sermon.id)) continue;
        const s = sermon as { sourceSermonId?: string | null; versionOf?: string | null };
        const raiz = s.sourceSermonId ?? s.versionOf;
        if (raiz && vivos.has(raiz)) out.push({ from: sermon.id, to: raiz });
    }
    return out;
}

export interface RekeyDeps {
    fetchLive: (id: string) => Promise<LiveSermon>;
    write: (entry: BriefcaseEntry) => Promise<void>;
    remove: (id: string) => Promise<void>;
    now?: () => Date;
}

/**
 * Guarda el sermón vivo en lugar de cada copia huérfana y borra la copia.
 * Solo si el servidor confirma que la copia YA NO EXISTE: una copia
 * archivada (la unificación archivó las viejas) o un sermón archivado en la
 * web tampoco están entre los publicados, y lo guardado es lo que el pastor
 * preparó. Solo con lo que llegó DEL SERVIDOR; si falla, queda como estaba.
 * Devuelve cuántas se movieron.
 */
export async function rekeyBriefcase(
    saved: readonly BriefcaseEntry[],
    live: readonly SermonSummary[],
    deps: RekeyDeps,
): Promise<number> {
    const guardados = new Set(saved.map((e) => e.sermon.id));
    let movidas = 0;
    for (const { from, to } of briefcaseOrphans(saved, live)) {
        try {
            const copia = await deps.fetchLive(from);
            if (copia.sermon || copia.fromCache) continue;
            if (!guardados.has(to)) {
                const { sermon, fromCache } = await deps.fetchLive(to);
                if (!sermon || fromCache) continue;
                await deps.write({ sermon, savedAt: (deps.now?.() ?? new Date()).toISOString() });
                guardados.add(to);
            }
            await deps.remove(from);
            movidas++;
        } catch {
            // Queda para la próxima vez que haya red.
        }
    }
    return movidas;
}
