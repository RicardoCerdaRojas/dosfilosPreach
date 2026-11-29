import { extractoLegible } from '../library/consulta/armarConsulta';

/**
 * La parte pura de la revisión de posturas contrarias (ADR-033): el pedido al
 * clasificador y la lectura de su respuesta. `findDissentingChunks` hace la
 * búsqueda y la llamada; acá no hay I/O.
 */

export interface ContraScanCandidate {
    chunkId: string;
    resourceId: string;
    resourceTitle: string;
    resourceAuthor: string;
    page?: number;
    text: string;
    score: number;
    fromPersonalLibrary: boolean;
}

export interface DissentingChunkPayload {
    chunkId: string;
    resourceId: string;
    resourceTitle: string;
    resourceAuthor: string;
    page?: number;
    excerpt: string;
    tension: string;
    score: number;
    fromPersonalLibrary: boolean;
}

/** Largo del extracto que muestra el modal (tres renglones). */
export const CONTRA_SCAN_EXCERPT_CHARS = 280;

/**
 * El extracto para MOSTRAR. `extractoLegible` limpia las tablas enteras; acá
 * se quitan además los restos de separador que quedan cuando el fragmento
 * empieza a mitad de una fila (`:--- | :--- |`) o usa separadores cortos
 * (`|:-:|:-:|`). Sólo fichas hechas de `:` y `-` con al menos un `:` o tres
 * guiones: un guion suelto o «—» son texto.
 */
export function contraScanExcerpt(texto: string): string {
    const limpio = extractoLegible(texto, Number.MAX_SAFE_INTEGER)
        .replace(/(^|\s)(?::-+:?|-+:|:?-{3,}:?)(?=\s|$)/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();
    return limpio.length > CONTRA_SCAN_EXCERPT_CHARS ? `${limpio.slice(0, CONTRA_SCAN_EXCERPT_CHARS)}…` : limpio;
}

/** Red por si el modelo desobedece la regla: el fragmento nunca es «tuyo». */
export function contraScanTension(tension: string): string {
    return tension.trim().replace(/\b([Tt])u fragmento\b/g, (_m, t: string) => (t === 'T' ? 'El fragmento' : 'el fragmento'));
}

/*
 * QUIÉN DICE QUÉ. La regla vieja pedía la frase «en tú» y el modelo escribió
 * «Tu fragmento propone…» sobre un párrafo de Adams (fundador, 2026-11-29):
 * el pastor leía que el fragmento era suyo. El fragmento es del AUTOR; «tú»
 * es solo el pastor y su idea.
 */
export const CONTRA_SCAN_SYSTEM = `Eres un revisor teológico riguroso y honesto. Tu tarea: dada una IDEA CENTRAL de un sermón y una lista de fragmentos de la biblioteca del pastor, identificar cuáles fragmentos presentan una POSICIÓN CONTRARIA, una OBJECIÓN, una MATIZACIÓN seria o una TENSIÓN real frente a esa idea central.

Reglas inviolables:
- Clasificas SOLO los fragmentos provistos. NUNCA inventas una posición contraria que no esté en el texto del fragmento.
- Un fragmento que simplemente repite o apoya la idea central NO es disenso: descártalo.
- Disenso real = el fragmento empujaría al pastor a defender mejor, reformular o reconocer un límite de su idea.
- Para cada fragmento disidente, redacta UNA frase ("tension") en español neutral que nombre con justicia en qué disiente de la idea del pastor. No exageres ni fabriques.
- El fragmento es del AUTOR del libro, NUNCA del pastor. Empieza la frase por el autor o por «El fragmento» («Adams sostiene que…», «El fragmento afirma que…»). Usa «tú»/«tu» SOLO para la idea del pastor («…frente a tu idea de que…»). Nunca escribas «tu fragmento».
- Si NINGÚN fragmento disiente de verdad, devuelve lista vacía. Es legítimo y preferible a inventar.`;

export function buildClassifyPrompt(centralIdea: string, candidates: ReadonlyArray<ContraScanCandidate>): string {
    const list = candidates
        .map(
            (c, i) =>
                `[${i}] (${c.resourceAuthor} — «${c.resourceTitle}»)\n"""${c.text.slice(0, 900)}"""`,
        )
        .join('\n\n');
    return `IDEA CENTRAL DEL SERMÓN:
"""${centralIdea}"""

FRAGMENTOS DE LA BIBLIOTECA (cada uno con su índice):
${list}

Devuelve SIEMPRE JSON válido (sin Markdown), con SOLO los fragmentos que disienten de verdad:
{
  "dissenting": [
    { "index": <número del fragmento>, "tension": "<una frase: en qué disiente de la idea central>" }
  ]
}
Si ninguno disiente, devuelve {"dissenting": []}.`;
}

/**
 * Las filas del clasificador → lo que ve el modal. Se descarta toda fila con
 * un índice fuera de la lista o sin tensión (el modelo no puede traer un
 * fragmento que no se le dio), y el extracto se MUESTRA limpio: sin las barras
 * de tabla del markdown extraído («| 13. «Yo ya he acabado…» | :--- |»;
 * fundador, 2026-11-29). El texto que leyó el clasificador no se toca.
 */
export function dissentingFromRows(rows: ReadonlyArray<unknown>, candidates: ReadonlyArray<ContraScanCandidate>): DissentingChunkPayload[] {
    const out: DissentingChunkPayload[] = [];
    const vistos = new Set<number>();
    for (const row of rows) {
        const idx = Number((row as { index?: unknown })?.index);
        const tension = contraScanTension(String((row as { tension?: unknown })?.tension ?? ''));
        if (!Number.isInteger(idx) || idx < 0 || idx >= candidates.length) continue;
        if (!tension || vistos.has(idx)) continue;
        vistos.add(idx);
        const c = candidates[idx]!;
        out.push({
            chunkId: c.chunkId,
            resourceId: c.resourceId,
            resourceTitle: c.resourceTitle,
            resourceAuthor: c.resourceAuthor,
            ...(c.page !== undefined ? { page: c.page } : {}),
            excerpt: contraScanExcerpt(c.text),
            tension,
            score: c.score,
            fromPersonalLibrary: c.fromPersonalLibrary,
        });
    }
    return out;
}
