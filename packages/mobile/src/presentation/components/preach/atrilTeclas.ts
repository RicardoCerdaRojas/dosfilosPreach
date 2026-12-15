/**
 * Pedal, pasador o teclado en el atril (lote 6).
 *
 * Los pedales de músicos (AirTurn, PageFlip) y los pasadores de diapositivas
 * se presentan al iPad como un teclado: mandan flechas, Re Pág/Av Pág o
 * espacio, según el modo de fábrica. Se aceptan todas, así el pastor no tiene
 * que configurar nada.
 *
 * Los códigos son los de uso HID (`UIKeyboardHIDUsage`), que no dependen de la
 * distribución del teclado.
 */

export const HID = {
    espacio: 0x2c,
    rePag: 0x4b,
    avPag: 0x4e,
    derecha: 0x4f,
    izquierda: 0x50,
    abajo: 0x51,
    arriba: 0x52,
} as const;

export type AccionDeTecla = 'pagina-siguiente' | 'pagina-anterior' | 'movimiento-siguiente' | 'movimiento-anterior';

const ADELANTE: readonly number[] = [HID.derecha, HID.abajo, HID.avPag, HID.espacio];
const ATRAS: readonly number[] = [HID.izquierda, HID.arriba, HID.rePag];

/**
 * Qué hace una tecla en el atril, o `null` si no hace nada.
 *
 * - → ↓ Av Pág espacio: página siguiente. ← ↑ Re Pág: página anterior.
 * - Con Mayús, las flechas y las de página saltan de movimiento.
 * - Mayús + espacio retrocede, como en un navegador.
 * - Con Cmd, Ctrl u Opción es un atajo del sistema: no se toca.
 */
export function accionDeTecla(codigo: number, mayus: boolean, otroModificador: boolean): AccionDeTecla | null {
    if (otroModificador) return null;
    if (codigo === HID.espacio) return mayus ? 'pagina-anterior' : 'pagina-siguiente';
    if (ADELANTE.includes(codigo)) return mayus ? 'movimiento-siguiente' : 'pagina-siguiente';
    if (ATRAS.includes(codigo)) return mayus ? 'movimiento-anterior' : 'pagina-anterior';
    return null;
}

/**
 * El movimiento al que salta Mayús + flecha, o `null` si no hay. Desde la
 * Lectura, adelante entra al primer movimiento; desde el primero, atrás vuelve
 * a la Lectura (`'lectura'`), igual que al pasar páginas.
 */
export function movimientoDestino(
    actual: number,
    total: number,
    enLectura: boolean,
    hayLectura: boolean,
    hacia: 1 | -1,
): number | 'lectura' | null {
    if (enLectura) return hacia > 0 && total > 0 ? 0 : null;
    const destino = actual + hacia;
    if (destino >= 0 && destino < total) return destino;
    if (destino < 0 && hayLectura) return 'lectura';
    return null;
}

/**
 * El doble toque del Apple Pencil hace lo que el pastor eligió en Ajustes del
 * iPad, como en las apps de notas: «Cambiar a goma» y «Cambiar a la anterior»
 * alternan lápiz y goma (en el atril no hay más herramientas que esas dos para
 * volver). «Ignorar», la paleta y lo demás no hacen nada.
 */
export function dobleToqueCambiaGoma(accion: string): boolean {
    return accion === 'goma' || accion === 'anterior';
}
