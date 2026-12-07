/**
 * Un toque por cosa dentro de una ventana: el segundo toque de un doble
 * toque no repite la acción.
 *
 * Lo pidió la revisión adversarial para «Ya la prediqué» y el «Sí» del
 * inicio: el botón desaparece cuando la caché se actualiza, pero un doble
 * toque llega antes del siguiente pintado y registraba DOS predicaciones.
 * `release` libera la cosa antes de tiempo (al deshacer, se puede volver a
 * marcar en el acto).
 */
export function createTapGuard(windowMs: number) {
    const last = new Map<string, number>();
    return {
        allow(key: string, now: number = Date.now()): boolean {
            const at = last.get(key);
            if (at !== undefined && now - at < windowMs) return false;
            last.set(key, now);
            return true;
        },
        release(key: string): void {
            last.delete(key);
        },
    };
}
