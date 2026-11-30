import { extractSectionsWithBody } from './sermonSections';
import { resolveAnnotationAnchor, type SermonAnnotationAnchor } from '../entities/SermonAnnotation';

/**
 * Los resaltados del púlpito en la WEB, con el mismo ancla que la tablet
 * (fase 5.4, D4). La tablet ancla cada marca al cuerpo CRUDO de una sección
 * (`extractSectionsWithBody`); la web selecciona sobre el texto YA DIBUJADO
 * (sin `**`, sin enlaces, sin etiquetas). Aquí se traduce de uno a otro, en
 * los dos sentidos:
 *  - `locateRenderedSelection`: lo que el pastor seleccionó en pantalla →
 *    posición en el cuerpo crudo (para guardar la marca);
 *  - `sermonContentWithMarks`: las marcas guardadas → el markdown con
 *    `<mark>` para dibujarlas.
 */

/** El texto como se ve, con el índice de cada letra en el cuerpo crudo. */
export function plainViewOfMarkdown(body: string): { text: string; map: number[] } {
    const chars: string[] = [];
    const map: number[] = [];
    let i = 0;
    let inicioDeRenglon = true;
    const empuja = (c: string, at: number) => {
        // Espacios seguidos (y saltos) cuentan como uno: así se ve en pantalla.
        if (/\s/.test(c)) {
            if (chars.length === 0 || chars[chars.length - 1] === ' ') return;
            chars.push(' ');
            map.push(at);
            return;
        }
        chars.push(c);
        map.push(at);
    };
    while (i < body.length) {
        const c = body[i]!;
        if (inicioDeRenglon) {
            // Marcas de bloque al comienzo del renglón: cita, viñeta, número, encabezado.
            const m = body.slice(i).match(/^(?:[ \t]*(?:>[ \t]?)+|[ \t]*(?:[-*+]|\d+[.)])[ \t]+|#{1,6}[ \t]+)/);
            if (m) {
                i += m[0].length;
                inicioDeRenglon = false;
                continue;
            }
            inicioDeRenglon = false;
        }
        if (c === '\n') {
            empuja(' ', i);
            i += 1;
            inicioDeRenglon = true;
            continue;
        }
        if (c === '\\' && i + 1 < body.length) {
            empuja(body[i + 1]!, i + 1);
            i += 2;
            continue;
        }
        if (c === '<') {
            const fin = body.indexOf('>', i);
            if (fin !== -1 && /^<\/?[a-zA-Z][^<>]*>$/.test(body.slice(i, fin + 1))) {
                // `<br>` se ve como salto (espacio); las demás etiquetas no se ven.
                if (/^<br/i.test(body.slice(i, fin + 1))) empuja(' ', i);
                i = fin + 1;
                continue;
            }
        }
        if (c === '*' || c === '_' || c === '`') {
            i += 1;
            continue;
        }
        if (c === '[') {
            i += 1;
            continue;
        }
        if (c === ']' && body[i + 1] === '(') {
            const fin = body.indexOf(')', i);
            i = fin === -1 ? i + 1 : fin + 1;
            continue;
        }
        if (c === ']') {
            i += 1;
            continue;
        }
        empuja(c, i);
        i += 1;
    }
    return { text: chars.join(''), map };
}

const compacta = (s: string) => s.replace(/\s+/g, ' ');

/**
 * Dónde está, en el cuerpo crudo de la sección, el texto que el pastor
 * seleccionó en pantalla. Con varias apariciones manda el contexto (lo que se
 * veía antes y después de la selección). Devuelve el rango crudo `[start,
 * end)` o null si no se encuentra.
 */
export function locateRenderedSelection(
    body: string,
    selected: string,
    context: { before?: string; after?: string } = {},
): { start: number; end: number } | null {
    const buscado = compacta(selected).trim();
    if (!buscado) return null;
    const { text, map } = plainViewOfMarkdown(body);
    const antes = compacta(context.before ?? '');
    const despues = compacta(context.after ?? '');
    let mejor: number | null = null;
    let mejorPuntaje = -1;
    for (let at = text.indexOf(buscado); at !== -1; at = text.indexOf(buscado, at + 1)) {
        const previo = text.slice(Math.max(0, at - antes.length), at);
        const siguiente = text.slice(at + buscado.length, at + buscado.length + despues.length);
        let puntaje = 0;
        while (puntaje < previo.length && previo[previo.length - 1 - puntaje] === antes[antes.length - 1 - puntaje]) puntaje += 1;
        let p2 = 0;
        while (p2 < siguiente.length && siguiente[p2] === despues[p2]) p2 += 1;
        if (puntaje + p2 > mejorPuntaje) {
            mejorPuntaje = puntaje + p2;
            mejor = at;
        }
    }
    if (mejor === null) return null;
    const start = map[mejor]!;
    const end = map[mejor + buscado.length - 1]! + 1;
    return { start, end };
}

export interface ScreenMark {
    id: string;
    start: number;
    end: number;
    color: string;
    style: string;
}

/**
 * Un rango que se puede envolver en `<mark>` sin romper el texto: dentro de un
 * solo párrafo, sin etiquetas y con los `*`/`_` parejos (si no, la negrita o
 * la cursiva quedarían cortadas a la mitad). Lo que no se puede, no se dibuja
 * (la marca sigue guardada: es del pastor).
 */
export function markIsSafe(body: string, start: number, end: number): boolean {
    const trozo = body.slice(start, end);
    if (!trozo || /\n\s*\n|[<>]/.test(trozo)) return false;
    // Parejos dentro del rango Y desde el comienzo del párrafo hasta el
    // rango: si no, el rango empieza o termina dentro de una negrita.
    const inicioParrafo = Math.max(0, body.lastIndexOf('\n\n', start));
    const antes = body.slice(inicioParrafo, start);
    const cuenta = (t: string, re: RegExp) => (t.match(re) ?? []).length;
    // Corridas, no caracteres: `**` abre o cierra una sola vez.
    const marcas = [/\*+/g, /(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, /`+/g];
    return marcas.every((re) => cuenta(trozo, re) % 2 === 0 && cuenta(antes, re) % 2 === 0);
}

/** Envuelve los rangos (que no se pisen) en `<mark>` con sus datos. */
export function insertScreenMarks(body: string, marks: readonly ScreenMark[]): string {
    const ordenadas = [...marks].filter((m) => markIsSafe(body, m.start, m.end)).sort((a, b) => a.start - b.start);
    const sinPisar: ScreenMark[] = [];
    for (const m of ordenadas) {
        const previa = sinPisar[sinPisar.length - 1];
        if (!previa || m.start >= previa.end) sinPisar.push(m);
    }
    let out = body;
    for (const m of [...sinPisar].reverse()) {
        const abre = `<mark data-annotation-id="${m.id}" data-color="${m.color}" data-style="${m.style}">`;
        out = out.slice(0, m.start) + abre + out.slice(m.start, m.end) + '</mark>' + out.slice(m.end);
    }
    return out;
}

export interface StoredScreenMark extends SermonAnnotationAnchor {
    id: string;
    color: string;
    style?: string;
}

/**
 * El markdown del sermón con las marcas guardadas, sección por sección. Sin
 * marcas devuelve el texto tal cual. Una marca cuyo texto ya no está (el
 * sermón se editó) no se dibuja: queda guardada.
 */
export function sermonContentWithMarks(content: string, marks: readonly StoredScreenMark[]): string {
    if (marks.length === 0 || !content) return content;
    const porSeccion = new Map<string, StoredScreenMark[]>();
    for (const m of marks) {
        const l = porSeccion.get(m.sectionSlug) ?? [];
        l.push(m);
        porSeccion.set(m.sectionSlug, l);
    }
    const partes: string[] = [];
    for (const s of extractSectionsWithBody(content)) {
        const propias = porSeccion.get(s.slug) ?? [];
        const rangos: ScreenMark[] = [];
        for (const m of propias) {
            const r = resolveAnnotationAnchor(m, s.body);
            if (r) rangos.push({ id: m.id, start: r.start, end: r.end, color: m.color, style: m.style ?? 'highlight' });
        }
        const cuerpo = rangos.length ? insertScreenMarks(s.body, rangos) : s.body;
        partes.push(s.title ? `## ${s.title}\n\n${cuerpo}` : cuerpo);
    }
    return partes.join('\n\n');
}
