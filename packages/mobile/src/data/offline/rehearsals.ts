import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Los ensayos de un sermón (lote «Preparar sin olvidos»).
 *
 * Antes, salir del púlpito tras ensayar el sábado registraba una PREDICACIÓN:
 * ensuciaba el historial y el «Predicado ×n» de la lista, y el informe del
 * ensayo se tiraba. Ahora el ensayo se guarda aparte, EN ESTE iPad (decisión
 * del lote: no toca la cuenta ni la web; sirve de referencia para preparar).
 * Se guardan los últimos cinco; cerrar sesión los borra con lo demás.
 */
export const REHEARSAL_PREFIX = 'rehearsals:';
const key = (sermonId: string) => `${REHEARSAL_PREFIX}${sermonId}`;

/** Cuántos ensayos se recuerdan por sermón. */
export const MAX_REHEARSALS = 5;

export interface Rehearsal {
    /** Cuándo terminó (ISO). */
    at: string;
    totalSeconds: number;
    /** Lo que se había presupuestado en total. */
    budgetSeconds: number;
    rows: { slug: string; title: string; seconds: number }[];
}

/** El ensayo nuevo primero; los más viejos se caen. */
export function appendRehearsal(list: readonly Rehearsal[], entry: Rehearsal, max = MAX_REHEARSALS): Rehearsal[] {
    return [entry, ...list].slice(0, max);
}

function parse(raw: string | null): Rehearsal[] {
    if (!raw) return [];
    try {
        const value: unknown = JSON.parse(raw);
        return Array.isArray(value) ? (value as Rehearsal[]).filter((r) => typeof r?.totalSeconds === 'number' && typeof r?.at === 'string') : [];
    } catch {
        return [];
    }
}

export async function readRehearsals(sermonId: string): Promise<Rehearsal[]> {
    return parse(await AsyncStorage.getItem(key(sermonId)));
}

export async function saveRehearsal(sermonId: string, entry: Rehearsal): Promise<Rehearsal[]> {
    const list = appendRehearsal(await readRehearsals(sermonId), entry);
    await AsyncStorage.setItem(key(sermonId), JSON.stringify(list));
    return list;
}
