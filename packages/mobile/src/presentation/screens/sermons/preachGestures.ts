/**
 * Los toques del atril (A3 de la fase Púlpito premium).
 *
 * Antes, CUALQUIER par de toques en menos de 300 ms apagaba la pantalla. El
 * comentario decía «doble toque con dos dedos», pero el código no miraba los
 * dedos: avanzar dos páginas rápido —lo que hace un predicador que se pasó de
 * largo— dejaba la pantalla en negro frente a la congregación.
 *
 * Ahora:
 * - Un dedo, cualquier cadencia: pasa página (o muestra los controles en el
 *   centro). Dos toques rápidos son dos páginas, como se espera.
 * - Dos dedos dos veces seguidas: pantalla negra. Es un gesto que no se hace
 *   por accidente con el pulgar mientras se predica.
 * - El toque de un dedo que llega durante un gesto de dos dedos NO pasa
 *   página: el primer dedo de un toque con dos también dispara el toque
 *   simple, y sin este filtro el apagado avanzaba una página antes.
 */
export const BLACKOUT_WINDOW_MS = 450;
export const MULTI_TOUCH_GRACE_MS = 400;

export type TapZone = 'back' | 'center' | 'forward';

export function tapZone(x: number, width: number): TapZone {
    if (x < width / 3) return 'back';
    if (x > (width * 2) / 3) return 'forward';
    return 'center';
}

/** Lo que el gesto necesita de cada dedo en la pantalla. */
export interface TouchPoint {
    identifier: string | number;
}

/**
 * Dedos que bajaron casi juntos. `touches` cuenta TODOS los dedos sobre la
 * pantalla: un pulgar apoyado en el borde hacía que cada toque llegara como
 * «dos dedos», bloqueaba el pase de página y podía apagar la pantalla
 * (revisión adversarial de A3). Sólo cuentan los que empezaron hace menos de
 * esto.
 */
export const SIMULTANEOUS_MS = 150;

export interface GestureGate {
    /** Al tocar la pantalla. Devuelve true si ese toque completa el apagado. */
    touchStart(touches: readonly TouchPoint[], now: number): boolean;
    /** Un toque simple: ¿se atiende o es parte de un gesto de dos dedos? */
    acceptsTap(now: number): boolean;
}

export function createGestureGate(): GestureGate {
    let lastMultiAt = -Infinity;
    let suppressUntil = -Infinity;
    const startedAt = new Map<string | number, number>();
    return {
        touchStart(touches, now) {
            // Se olvidan los dedos que ya se levantaron.
            const present = new Set(touches.map((t) => t.identifier));
            for (const id of [...startedAt.keys()]) if (!present.has(id)) startedAt.delete(id);
            for (const t of touches) if (!startedAt.has(t.identifier)) startedAt.set(t.identifier, now);

            const fresh = [...startedAt.values()].filter((at) => now - at <= SIMULTANEOUS_MS).length;
            if (fresh < 2) return false;
            suppressUntil = now + MULTI_TOUCH_GRACE_MS;
            const completes = now - lastMultiAt <= BLACKOUT_WINDOW_MS;
            // Tras apagar, el próximo par empieza de cero: tres toques no
            // apagan y vuelven a apagar.
            lastMultiAt = completes ? -Infinity : now;
            return completes;
        },
        acceptsTap(now) {
            return now > suppressUntil;
        },
    };
}

/**
 * ¿Fue un deslizamiento? Se decide al SOLTAR, con el punto de partida: el
 * `Pressable` del atril pisa los manejadores del sistema de respuesta y el
 * deslizamiento nunca llegaba a pasar página (anterior a esta fase).
 */
export const SWIPE_MIN_PX = 48;

export function swipeDirection(startX: number | null, endX: number): -1 | 0 | 1 {
    if (startX === null) return 0;
    const dx = endX - startX;
    // Una posición que falta daba NaN, y NaN no es «menos de 48»: el toque se
    // leía como deslizamiento hacia atrás y nunca traía los controles de
    // vuelta (bosquejo en el iPad, 2026-12-07).
    if (!Number.isFinite(dx)) return 0;
    if (Math.abs(dx) <= SWIPE_MIN_PX) return 0;
    return dx < 0 ? 1 : -1;
}

/**
 * Qué hace el toque sobre una palabra del manuscrito (lote «Domingo seguro»).
 *
 * Antes una cita `[n]` o una referencia bíblica abrían su capa con cualquier
 * toque, también en los tercios de los costados: el pastor que avanzaba con
 * el pulgar en el borde derecho y caía sobre «Juan 3:16» abría un versículo
 * frente a la congregación en vez de pasar la página. Ahora, predicando, los
 * costados SIEMPRE pasan página; las capas se abren solo desde el centro.
 */
export type WordTapAction = 'citation' | 'reference' | 'page';

/**
 * Solo PREDICANDO (reloj en marcha): al preparar, con el reloj quieto, las
 * citas del margen derecho tienen que poder abrirse (revisión adversarial).
 * Con VoiceOver la pantalla pasa `live` en falso: su toque llega al centro de
 * la palabra y la cita quedaba inalcanzable.
 */
export function edgeTurnsPage(x: number, width: number, live: boolean): boolean {
    return live && tapZone(x, width) !== 'center';
}

export function wordTapAction(word: { citation: boolean; reference: boolean }, x: number, width: number, live: boolean): WordTapAction {
    if (edgeTurnsPage(x, width, live)) return 'page';
    if (word.citation) return 'citation';
    if (word.reference) return 'reference';
    return 'page';
}

/**
 * El lápiz del atril con candado: con el reloj corriendo, un toque no lo
 * prende (un roce dejaba el atril dibujando y sin pasar página); hace falta
 * mantenerlo apretado. Apagarlo, siempre con un toque.
 */
export type PenPress = 'toggle' | 'hint';

export function penPressAction(penActive: boolean, live: boolean, long: boolean): PenPress {
    if (penActive || !live || long) return 'toggle';
    return 'hint';
}

/**
 * Qué hace un toque del DEDO sobre la capa de tinta con «sólo Apple Pencil»
 * (el lápiz escribe, el dedo maneja). `under` es lo que hay bajo el dedo, si
 * abre algo. Misma regla que el toque sobre el texto (`wordTapAction`):
 * predicando, los costados pasan página aunque caigan en una cita.
 */
export type FingerTapAction = 'citation' | 'reference' | 'apparatus' | 'page';

export function fingerTapAction(
    under: 'citation' | 'reference' | 'apparatus' | null,
    x: number,
    width: number,
    live: boolean,
): FingerTapAction {
    if (under === null || edgeTurnsPage(x, width, live)) return 'page';
    return under;
}
