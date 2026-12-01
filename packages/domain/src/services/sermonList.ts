import type { Sermon } from '../entities/Sermon';
import { canonicalPassageKey, sermonPassageBooks } from './sermonPassage';

/**
 * Las reglas de la lista de sermones (fase 3 del módulo de sermones,
 * 2026-11-30). Antes vivían dentro de la página de la lista (725 líneas), sin
 * pruebas: qué sermón se ve, cuál es un estudio en curso, qué busca la caja de
 * búsqueda, en qué orden salen y qué le falta a cada uno.
 *
 * Todo trabaja sobre el RESUMEN de la lista (sin texto): por eso `hasContent`,
 * `timesPreached` y `lastPreachedAt` en vez del contenido y el historial.
 */
export type SermonListItem = Pick<Sermon, 'id' | 'status' | 'title' | 'bibleReferences' | 'tags' | 'updatedAt'> &
    Partial<Pick<Sermon, 'wizardProgress' | 'sourceSermonId' | 'hasContent' | 'scheduledDate' | 'timesPreached' | 'lastPreachedAt' | 'preachingHistory' | 'createdAt'>>;

// ── Qué se ve ─────────────────────────────────────────────────────────────

/**
 * Lo que NO va en la lista de sermones: el estado de fábrica `working`, el
 * borrador del asistente que todavía no tiene texto, y el borrador sin texto
 * con estudio guiado en curso (vive en «Estudios en curso»; sin esta regla
 * salía en las dos vistas: revisión adversarial de la fase 3). Un sermón
 * publicado o archivado se ve siempre, aunque venga del asistente.
 */
export function isHiddenFromSermonList(s: SermonListItem, hasSeed: boolean): boolean {
    if (s.status === 'working') return true;
    if (s.status !== 'draft') return false;
    if (isStudyInProgress(s, hasSeed)) return true;
    return !!s.wizardProgress && !s.sourceSermonId && !s.hasContent;
}

/** Un estudio guiado a medio hacer: semilla, sin texto, todavía borrador. */
export function isStudyInProgress(s: SermonListItem, hasSeed: boolean): boolean {
    return hasSeed && s.status === 'draft' && !s.hasContent;
}

// ── Búsqueda ──────────────────────────────────────────────────────────────

/** Minúsculas y sin acentos: «Jonás» y «jonas» son lo mismo para buscar. */
export function normalizeSearchText(s: string): string {
    return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Busca en el título, los pasajes, las etiquetas y el pasaje del estudio (más
 * lo que mande quien llama, p. ej. el nombre de la serie). Cada palabra tiene
 * que aparecer en alguna parte: «juan 3» encuentra «Juan 3:16», y «gracia
 * jonas» encuentra el sermón de Jonás que habla de la gracia.
 */
export function sermonMatchesSearch(s: SermonListItem, query: string, extra: readonly (string | null | undefined)[] = []): boolean {
    const palabras = normalizeSearchText(query).split(' ').filter(Boolean);
    if (palabras.length === 0) return true;
    const pajar = normalizeSearchText(
        [
            s.title, ...(s.bibleReferences ?? []), ...(s.tags ?? []), s.wizardProgress?.passage, ...extra,
            // El nombre entero del libro: «Salmos» encuentra «Salmo 23» y
            // «Sal 23» (la forma de la app dice «Salmo» con un capítulo).
            ...sermonPassageBooks(s.bibleReferences).flatMap((b) => [b.nameEs, b.nameEn]),
        ]
            .filter((x): x is string => typeof x === 'string')
            .join(' \u0001 '),
    );
    return palabras.every((p) => pajar.includes(p));
}

// ── Días ──────────────────────────────────────────────────────────────────

const dos = (n: number) => String(n).padStart(2, '0');
const diaLocal = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;

/**
 * El DÍA de una fecha guardada, como «AAAA-MM-DD». Una fecha a medianoche UTC
 * exacta es una fecha sin hora (los diálogos del plan guardaban
 * `new Date('2026-12-06')`): vale su día UTC; en Chile, leída en hora local,
 * sería el sábado. Cualquier otra fecha vale su día local. Es la misma regla
 * que `fromStoredDate` de la web.
 */
export function storedDay(d: Date | string | number | null | undefined): string | null {
    if (d === null || d === undefined) return null;
    const f = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(f.getTime())) return null;
    const soloDia = f.getUTCHours() === 0 && f.getUTCMinutes() === 0 && f.getUTCSeconds() === 0 && f.getUTCMilliseconds() === 0;
    return soloDia ? `${f.getUTCFullYear()}-${dos(f.getUTCMonth() + 1)}-${dos(f.getUTCDate())}` : diaLocal(f);
}

/** El día local de hoy, más `n` días. */
export function localDayFrom(now: Date, n = 0): string {
    return diaLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
}

/** El día de la última predicación registrada (resumen o historial completo). */
function ultimaPredicacion(s: SermonListItem): string | null {
    if (s.lastPreachedAt) return storedDay(s.lastPreachedAt);
    let ultima: string | null = null;
    for (const log of s.preachingHistory ?? []) {
        const dia = storedDay(log?.date);
        if (dia && (!ultima || dia > ultima)) ultima = dia;
    }
    return ultima;
}

// ── Qué falta ─────────────────────────────────────────────────────────────

/**
 * Lo que le falta a un sermón para el domingo, sobrio a propósito:
 *  - `noPassage`: no tiene pasaje (cualquiera menos archivado).
 *  - `noDate`: un BORRADOR sin fecha de predicación. A un publicado viejo no se
 *    le pide fecha: casi ninguno la tiene y el aviso sería ruido en 200 tarjetas.
 *  - `notRegistered`: la fecha ya pasó y no se registró que se predicó.
 * «Sin publicar» no se dice: el chip de estado ya lo dice.
 */
export type SermonGap = 'noPassage' | 'noDate' | 'notRegistered';

export function sermonGaps(s: SermonListItem, now: Date): SermonGap[] {
    if (s.status === 'archived') return [];
    const faltas: SermonGap[] = [];
    if (!(s.bibleReferences ?? []).some((r) => typeof r === 'string' && r.trim())) faltas.push('noPassage');
    const dia = storedDay(s.scheduledDate);
    if (!dia && s.status !== 'published') faltas.push('noDate');
    if (dia && dia < localDayFrom(now)) {
        const ultima = ultimaPredicacion(s);
        if (!ultima || ultima < dia) faltas.push('notRegistered');
    }
    return faltas;
}

// ── Orden y «esta semana» ─────────────────────────────────────────────────

export type SermonListSort = 'recent' | 'upcoming' | 'canonical';

/** ¿Se registró que se predicó? (resumen o historial completo). */
export function isPreached(s: SermonListItem): boolean {
    return (s.timesPreached ?? 0) > 0 || !!s.lastPreachedAt || (s.preachingHistory?.length ?? 0) > 0;
}

/**
 * El año de un sermón para el archivo (fase 6.2): el de su última
 * predicación; si no se predicó, el de su fecha programada; si no, el de su
 * creación.
 */
export function sermonYear(s: SermonListItem): number | null {
    const dia = (s.lastPreachedAt ? storedDay(s.lastPreachedAt) : null) ?? storedDay(s.scheduledDate) ?? storedDay(s.createdAt);
    return dia ? Number(dia.slice(0, 4)) : null;
}

/**
 * `recent`: lo último editado primero (como antes).
 * `canonical`: en el orden de la Biblia, por el primer pasaje (fase 6.2).
 * `upcoming`: primero los que tienen fecha de hoy en adelante, del más
 * cercano al más lejano; después el resto, por última edición.
 */
export function sortSermonList<T extends SermonListItem>(list: readonly T[], sort: SermonListSort, now: Date): T[] {
    const porEdicion = (a: T, b: T) => b.updatedAt.getTime() - a.updatedAt.getTime();
    if (sort === 'recent') return [...list].sort(porEdicion);
    if (sort === 'canonical') {
        // Génesis a Apocalipsis, capítulo, versículo; sin pasaje al final; empates por edición.
        const clave = new Map(list.map((s) => [s.id, canonicalPassageKey(s.bibleReferences)]));
        return [...list].sort((a, b) => clave.get(a.id)! - clave.get(b.id)! || porEdicion(a, b));
    }
    const hoy = localDayFrom(now);
    const proximo = (s: T) => {
        const d = storedDay(s.scheduledDate);
        return d && d >= hoy ? d : null;
    };
    return [...list].sort((a, b) => {
        const da = proximo(a);
        const db = proximo(b);
        if (da && db) return da < db ? -1 : da > db ? 1 : porEdicion(a, b);
        if (da) return -1;
        if (db) return 1;
        return porEdicion(a, b);
    });
}

/**
 * Los sermones con fecha en los próximos siete días (hoy incluido), del más
 * cercano al más lejano. Es el bloque de arriba de la lista: lo que se predica
 * esta semana. Los archivados no cuentan.
 */
export function sermonsThisWeek<T extends SermonListItem>(list: readonly T[], now: Date): T[] {
    const hoy = localDayFrom(now);
    const fin = localDayFrom(now, 6);
    return list
        .filter((s) => {
            if (s.status === 'archived') return false;
            const d = storedDay(s.scheduledDate);
            return !!d && d >= hoy && d <= fin;
        })
        .sort((a, b) => (storedDay(a.scheduledDate)! < storedDay(b.scheduledDate)! ? -1 : 1));
}
