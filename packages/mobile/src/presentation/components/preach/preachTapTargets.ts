import { createContext, useContext, useEffect, type RefObject } from 'react';
import type { View } from 'react-native';

/**
 * Lo que se abre con un toque sobre el manuscrito, cuando el toque no llega
 * al texto.
 *
 * Con el lápiz activo y «sólo Apple Pencil», la capa de tinta queda encima
 * del sermón y se queda con todos los toques: el dedo pasaba página o traía
 * los controles, pero nunca abría la cita, la referencia o la cita plegada
 * que tenía debajo (revisión del atril, 2026-10). Los toques no se pueden
 * reenviar a la vista de abajo, así que cada parte del texto que abre algo
 * se anota aquí y la pantalla pregunta qué hay bajo el dedo antes de navegar.
 */
export type TapTarget =
    | { kind: 'citation'; ordinals: number[] }
    | { kind: 'reference'; reference: string }
    | { kind: 'apparatus'; text: string };

/**
 * Lo que una parte del texto tiene bajo un punto de PANTALLA: qué abre
 * (`null` si es una palabra común) y a qué distancia del dedo. La palabra
 * común cuenta: si es la más cercana, no se abre la cita del renglón de al
 * lado (revisión adversarial).
 */
export interface TapHit {
    target: TapTarget | null;
    distance: number;
}

/** El acierto de esta parte bajo el punto, o `null` si no le toca. */
export type TapFinder = (pageX: number, pageY: number) => Promise<TapHit | null>;

export interface TapTargets {
    /** Anota un buscador; devuelve con qué borrarlo. */
    register(finder: TapFinder): () => void;
    /** Lo que abre la parte MÁS CERCANA al dedo, o `null`. */
    find(pageX: number, pageY: number): Promise<TapTarget | null>;
}

export function createTapTargets(): TapTargets {
    const finders = new Set<TapFinder>();
    return {
        register(finder) {
            finders.add(finder);
            return () => {
                finders.delete(finder);
            };
        },
        async find(pageX, pageY) {
            // Todos a la vez: cada uno mide su vista, y medir es asíncrono.
            const hits = await Promise.all([...finders].map((f) => f(pageX, pageY).catch(() => null)));
            let best: TapHit | null = null;
            for (const hit of hits) if (hit && (!best || hit.distance < best.distance)) best = hit;
            return best?.target ?? null;
        },
    };
}

export const TapTargetsContext = createContext<TapTargets | null>(null);

export function useTapTargets(): TapTargets | null {
    return useContext(TapTargetsContext);
}

export interface Rect {
    x: number;
    y: number;
    width: number;
    height: number;
}

/**
 * Margen del dedo, en puntos. Una cita `[3]` es angosta y el dedo no cae
 * exacto; más que esto y se abre la palabra de al lado.
 */
export const FINGER_SLOP = 8;

/** Distancia del punto al rectángulo: 0 si cae adentro. */
export function distanceToRect(r: Rect, x: number, y: number): number {
    const dx = Math.max(r.x - x, 0, x - (r.x + r.width));
    const dy = Math.max(r.y - y, 0, y - (r.y + r.height));
    return Math.hypot(dx, dy);
}

/**
 * Cuál de los rectángulos (relativos al contenedor) está bajo el punto, con
 * el margen del dedo, y a qué distancia. Cuenta la distancia al BORDE, no al
 * centro: la cita `[2]` va pegada al final de su palabra, y por el centro un
 * toque sobre ella elegía la palabra siguiente (revisión adversarial). Si dos
 * quedan a la misma distancia, el de centro más cercano.
 */
export function rectUnder<K>(
    rects: Iterable<[K, Rect]>,
    x: number,
    y: number,
    slop = FINGER_SLOP,
): { key: K; distance: number } | null {
    let best: { key: K; distance: number; center: number } | null = null;
    for (const [key, r] of rects) {
        const distance = distanceToRect(r, x, y);
        if (distance > slop) continue;
        const center = Math.hypot(x - (r.x + r.width / 2), y - (r.y + r.height / 2));
        if (!best || distance < best.distance || (distance === best.distance && center < best.center)) {
            best = { key, distance, center };
        }
    }
    return best && { key: best.key, distance: best.distance };
}

/** Dónde está la vista en la ventana, ahora (el documento continuo se desplaza). */
export function measureInWindow(view: View | null): Promise<Rect | null> {
    if (!view) return Promise.resolve(null);
    return new Promise((resolve) => {
        view.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
    });
}

/**
 * Una vista entera que abre una sola cosa (la cita plegada): todo punto
 * dentro de ella la abre.
 */
export function useWholeViewTapTarget(view: RefObject<View | null>, target: TapTarget | null) {
    const targets = useTapTargets();
    useEffect(() => {
        if (!targets || !target) return;
        return targets.register(async (pageX, pageY) => {
            const at = await measureInWindow(view.current);
            if (!at) return null;
            return rectUnder([[0, at]], pageX, pageY, 0) === null ? null : { target, distance: 0 };
        });
    }, [targets, target, view]);
}
