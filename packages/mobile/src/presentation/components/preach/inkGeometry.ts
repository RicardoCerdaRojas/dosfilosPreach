import type { InkStroke } from '@dosfilos/domain';
import { sameStroke, toScreenSpace } from '@dosfilos/domain';
import type { InkColor } from '@dosfilos/domain';
import type { ReadingModeTokens } from '@/core/theme/readingModes';

/** Lo mínimo que la goma necesita de una nota: su id y sus trazos. */
export interface ErasableNote {
    id: string;
    strokes: InkStroke[];
}

export interface Rect {
    x: number;
    y: number;
    height: number;
}

/** Hasta dónde llega la goma desde el dedo, en puntos de pantalla. */
export const ERASER_RADIUS = 28;

/**
 * El trazo más cercano al punto, si hay alguno al alcance de la goma.
 *
 * Devuelve el TRAZO mismo y no su número: al borrar se corren los números,
 * y un mismo toque repetido mientras la pantalla todavía no se redibujó
 * borraba el trazo vecino (revisión de la fase «Atril: tinta y lectura»).
 * `skip` son los trazos que este gesto ya borró.
 */
export function nearestStroke(
    notes: ErasableNote[],
    rectFor: (note: ErasableNote) => Rect | null,
    bodySize: number,
    x: number,
    y: number,
    skip: ReadonlySet<InkStroke> = new Set(),
): { noteId: string; stroke: InkStroke } | null {
    let best: { noteId: string; stroke: InkStroke } | null = null;
    let bestDistance = ERASER_RADIUS;
    for (const note of notes) {
        const rect = rectFor(note);
        if (!rect) continue;
        for (const stroke of note.strokes) {
            if (skip.has(stroke)) continue;
            for (const point of stroke.points) {
                const screen = toScreenSpace(point, rect, bodySize);
                const distance = Math.hypot(screen.x - x, screen.y - y);
                if (distance < bestDistance) {
                    bestDistance = distance;
                    best = { noteId: note.id, stroke };
                }
            }
        }
    }
    return best;
}

/**
 * La lista de notas sin ese trazo; una nota que se queda sin trazos se va.
 * El trazo se reconoce aunque sea otro objeto (releído de Firestore).
 */
export function withoutStroke<T extends ErasableNote>(notes: T[], noteId: string, stroke: InkStroke): T[] {
    return notes
        .map((note) =>
            note.id === noteId ? { ...note, strokes: note.strokes.filter((s) => !sameStroke(s, stroke)) } : note,
        )
        .filter((note) => note.strokes.length > 0);
}

/** La nota que tiene ese trazo, si alguna. */
export function noteWithStroke<T extends ErasableNote>(notes: readonly T[], stroke: InkStroke): T | null {
    return notes.find((note) => note.strokes.some((s) => sameStroke(s, stroke))) ?? null;
}

/** Vuelve a poner un trazo en su nota, en el lugar que tenía; o la nota entera si ya no estaba. */
export function withStrokeRestored<T extends ErasableNote>(notes: T[], snapshot: T, stroke: InkStroke, index: number): T[] {
    const current = notes.find((n) => n.id === snapshot.id);
    if (!current) return [...notes, { ...snapshot, strokes: [stroke] }];
    if (current.strokes.some((s) => sameStroke(s, stroke))) return notes;
    const strokes = [...current.strokes];
    strokes.splice(Math.min(index, strokes.length), 0, stroke);
    return notes.map((n) => (n.id === snapshot.id ? { ...n, strokes } : n));
}

/** Firma de lo que hay dibujado: qué notas y cuántos trazos. */
export function inkSignature(notes: ErasableNote[]): string {
    return notes.map((note) => `${note.id}:${note.strokes.length}`).join('|');
}

/**
 * ¿Se sigue mostrando el trazo puente?
 *
 * El puente tapa el cuadro vacío entre soltar el dedo y que llegue la nota
 * guardada. Se muestra mientras lo dibujado sea EXACTAMENTE lo que había al
 * soltar. Antes bastaba con «no más trazos que al soltar», y al borrar con
 * la goma el total bajaba y el puente volvía: un trazo fantasma que la goma
 * no podía borrar porque no era una nota (el defecto que vio el fundador).
 */
export function showsBridge(bridgeSignature: string | null, current: string): boolean {
    return bridgeSignature !== null && bridgeSignature === current;
}

/**
 * El toque del Apple Pencil entre los que acaban de apoyarse, o `undefined`.
 *
 * RNGH da el tipo de puntero por EVENTO y lo toma de un toque cualquiera: con
 * la palma apoyada, el lápiz podía llegar como dedo y no escribir. El parche
 * nativo (`patches/react-native-gesture-handler+*.patch`) marca cada toque con
 * `stylus`. Sin esa marca (Android, donde el parche no toca nada) se usa el
 * tipo del evento, como antes.
 */
export function stylusTouchAmong<T extends object>(touches: readonly T[], eventIsStylus: boolean): T | undefined {
    // `stylus` no está en los tipos de RNGH: lo agrega el parche.
    const mark = (t: T) => (t as { stylus?: unknown }).stylus;
    if (touches.some((t) => typeof mark(t) === 'boolean')) return touches.find((t) => mark(t) === true);
    return eventIsStylus ? touches[0] : undefined;
}

/**
 * ¿Este toque escribe? Con «sólo Apple Pencil» (T-9) escribe el lápiz y el
 * dedo sigue navegando; si no, escribe cualquiera.
 */
export function touchWrites(isStylus: boolean, pencilOnly: boolean): boolean {
    return !pencilOnly || isStylus;
}

/**
 * Qué hace un toque sobre la capa de tinta cuando el texto de abajo se
 * desplaza (la Biblia): escribir o desplazar. Con el lápiz activo la capa tapa
 * la lista, y el «dos dedos desplazan» que se prometía no podía funcionar: los
 * toques nunca llegaban a la lista. Ahora la capa la mueve ella misma.
 *
 * - Dos dedos o más: desplazar, siempre.
 * - El lápiz: escribir.
 * - Un dedo: escribir, salvo con «sólo Apple Pencil», que desplaza.
 */
export function inkTouchMode(touches: number, isStylus: boolean, pencilOnly: boolean): 'draw' | 'scroll' {
    if (touches >= 2) return 'scroll';
    return touchWrites(isStylus, pencilOnly) ? 'draw' : 'scroll';
}

/** Cuánto puede moverse en vertical un dedo para que cuente como toque y no como desplazamiento. */
export const TAP_SLOP = 12;

/**
 * Con el lápiz activo sobre un texto que se desplaza (el sermón continuo,
 * «sólo Apple Pencil»), el dedo desplaza. Pero si apenas se movió en
 * vertical era un TOQUE (o un deslizamiento de lado): navega, como sobre el
 * texto. Con más de un dedo nunca: la palma no pasa página.
 */
export function fingerNavigates(maxVerticalTravel: number, touches: number): boolean {
    return touches === 1 && maxVerticalTravel < TAP_SLOP;
}

/**
 * El punto de un TOQUE del dedo (donde bajó), o `null` si se movió: un
 * arrastre corto no abre la cita que quedó bajo el dedo al soltar.
 */
export function tapPoint(
    start: { x: number; y: number },
    end: { x: number; y: number },
): { x: number; y: number } | null {
    return Math.hypot(end.x - start.x, end.y - start.y) < TAP_SLOP ? start : null;
}

/**
 * El color de pantalla de una tinta, en el modo de luz vigente. Uno solo para
 * la capa y para la barra: si no, el punto de la barra y el trazo podían no
 * coincidir. En tinta electrónica todo es negro (no hay color).
 */
/**
 * Tonos vivos para el resaltador: va al 30 %, y con los del lápiz (pensados
 * para leerse sobre blanco) el amarillo salía marrón.
 */
const HIGHLIGHTER: Record<InkColor, string | null> = {
    ink: null,
    red: '#f87171',
    blue: '#60a5fa',
    green: '#22c55e',
    yellow: '#facc15',
};

export function inkColorFor(color: InkColor, tokens: ReadingModeTokens, highlighter = false): string {
    if (tokens.highlightUnderline) return tokens.textPrimary;
    if (highlighter && HIGHLIGHTER[color]) return HIGHLIGHTER[color]!;
    switch (color) {
        case 'red':
            return tokens.timerOver;
        case 'blue':
            return tokens.accent;
        case 'green':
            return tokens.timerOk;
        case 'yellow':
            return tokens.timerWarn;
        default:
            return tokens.textPrimary;
    }
}
