import { describe, expect, it } from '@jest/globals';

import { accionDeTecla, dobleToqueCambiaGoma, HID, movimientoDestino } from '../atrilTeclas';

describe('teclas del pedal o del teclado (lote 6)', () => {
    it('cada modo de fábrica de un pedal pasa página: flechas, páginas o espacio', () => {
        for (const codigo of [HID.derecha, HID.abajo, HID.avPag, HID.espacio]) {
            expect(accionDeTecla(codigo, false, false)).toBe('pagina-siguiente');
        }
        for (const codigo of [HID.izquierda, HID.arriba, HID.rePag]) {
            expect(accionDeTecla(codigo, false, false)).toBe('pagina-anterior');
        }
    });

    it('con Mayús, las flechas y las de página saltan de movimiento', () => {
        expect(accionDeTecla(HID.derecha, true, false)).toBe('movimiento-siguiente');
        expect(accionDeTecla(HID.avPag, true, false)).toBe('movimiento-siguiente');
        expect(accionDeTecla(HID.izquierda, true, false)).toBe('movimiento-anterior');
        expect(accionDeTecla(HID.rePag, true, false)).toBe('movimiento-anterior');
    });

    it('Mayús + espacio retrocede una página, como en un navegador', () => {
        expect(accionDeTecla(HID.espacio, true, false)).toBe('pagina-anterior');
    });

    it('un atajo del sistema (Cmd, Ctrl, Opción) no pasa página', () => {
        expect(accionDeTecla(HID.derecha, false, true)).toBeNull();
        expect(accionDeTecla(HID.espacio, false, true)).toBeNull();
    });

    it('cualquier otra tecla no hace nada', () => {
        expect(accionDeTecla(0x04 /* a */, false, false)).toBeNull();
        expect(accionDeTecla(0x28 /* Intro */, false, false)).toBeNull();
    });
});

describe('a qué movimiento salta Mayús + flecha', () => {
    it('al vecino, dentro del sermón', () => {
        expect(movimientoDestino(1, 4, false, true, 1)).toBe(2);
        expect(movimientoDestino(1, 4, false, true, -1)).toBe(0);
    });

    it('del último no pasa de largo', () => {
        expect(movimientoDestino(3, 4, false, true, 1)).toBeNull();
    });

    it('del primero vuelve a la Lectura si la hay; si no, se queda', () => {
        expect(movimientoDestino(0, 4, false, true, -1)).toBe('lectura');
        expect(movimientoDestino(0, 4, false, false, -1)).toBeNull();
    });

    it('desde la Lectura, adelante entra al primer movimiento y atrás no hace nada', () => {
        expect(movimientoDestino(2, 4, true, true, 1)).toBe(0);
        expect(movimientoDestino(0, 4, true, true, -1)).toBeNull();
        expect(movimientoDestino(0, 0, true, true, 1)).toBeNull();
    });
});

describe('doble toque del Apple Pencil', () => {
    it('«Cambiar a goma» y «Cambiar a la anterior» alternan lápiz y goma', () => {
        expect(dobleToqueCambiaGoma('goma')).toBe(true);
        expect(dobleToqueCambiaGoma('anterior')).toBe(true);
    });

    it('«Ignorar», la paleta y lo demás no tocan la herramienta', () => {
        for (const accion of ['ignorar', 'colores', 'otra']) expect(dobleToqueCambiaGoma(accion)).toBe(false);
    });
});
