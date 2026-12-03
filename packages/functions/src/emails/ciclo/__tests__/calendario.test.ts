import { describe, expect, it } from 'vitest';
import {
    cercaDeUnCorreo, claveCompleta, correosDebidos, instanteLocal, partesLocales, vencimientos, zonaValida,
    VENTANA_MS, ZONA_POR_DEFECTO, type CuentaEnElCiclo,
} from '../calendario';

const H = 60 * 60 * 1000;
const D = 24 * H;
const SCL = 'America/Santiago';

// Prueba que empezó el 1 de diciembre de 2026 a las 15:30 en Santiago (UTC−3 en verano).
const INICIO = new Date('2026-12-01T18:30:00Z');
const FIN = new Date(INICIO.getTime() + 30 * D); // 31-dic 15:30 local

const cuenta = (extra: Partial<CuentaEnElCiclo> = {}): CuentaEnElCiclo => ({
    inicio: INICIO, fin: FIN, origen: 'alta', zona: SCL, situacion: 'prueba', enviados: new Set(), ...extra,
});

describe('calendario del ciclo: horas locales', () => {
    it('las 9:00 locales, en verano e invierno de Santiago y en México', () => {
        expect(instanteLocal(2026, 12, 3, 9, SCL).toISOString()).toBe('2026-12-03T12:00:00.000Z');
        expect(instanteLocal(2026, 7, 3, 9, SCL).toISOString()).toBe('2026-07-03T13:00:00.000Z');
        expect(instanteLocal(2026, 12, 3, 9, 'America/Mexico_City').toISOString()).toBe('2026-12-03T15:00:00.000Z');
    });

    it('cruzando un cambio de horario la hora local sigue exacta (segundo paso)', () => {
        // Nueva York adelanta el reloj el 8-mar-2026 a las 2:00 (07:00Z): las 3:00 ya son EDT.
        expect(instanteLocal(2026, 3, 8, 3, 'America/New_York').toISOString()).toBe('2026-03-08T07:00:00.000Z');
    });

    it('el día desborda bien (31 + 2 = 2 del mes siguiente)', () => {
        expect(instanteLocal(2026, 12, 33, 9, SCL).toISOString()).toBe('2027-01-02T12:00:00.000Z');
    });

    it('zona inválida o ausente: la por defecto', () => {
        expect(zonaValida('Marte/Olimpo')).toBe(ZONA_POR_DEFECTO);
        expect(zonaValida(undefined)).toBe(ZONA_POR_DEFECTO);
        expect(zonaValida(42)).toBe(ZONA_POR_DEFECTO);
        expect(zonaValida(SCL)).toBe(SCL);
    });

    it('vencimientos: 2/5/10 desde el inicio, 23/29 antes del fin, 30 cuando ya terminó', () => {
        const v = vencimientos(INICIO, FIN, SCL);
        expect(v.dia2.toISOString()).toBe('2026-12-03T12:00:00.000Z');
        expect(v.dia5.toISOString()).toBe('2026-12-06T12:00:00.000Z');
        expect(v.dia7.toISOString()).toBe('2026-12-08T12:00:00.000Z');
        expect(v.dia10.toISOString()).toBe('2026-12-11T12:00:00.000Z');
        expect(v.faltan7.toISOString()).toBe('2026-12-24T12:00:00.000Z');
        expect(v.manana.toISOString()).toBe('2026-12-30T12:00:00.000Z');
        expect(v.esencial.getTime()).toBe(FIN.getTime()); // 15:30 local: dentro del horario
    });

    it('el del día 30 nunca sale de noche ni de madrugada', () => {
        const finDeNoche = new Date('2026-12-31T23:30:00Z'); // 20:30 local
        expect(vencimientos(INICIO, finDeNoche, SCL).esencial.toISOString()).toBe('2027-01-01T12:00:00.000Z');
        const finDeMadrugada = new Date('2026-12-31T05:00:00Z'); // 02:00 local
        expect(vencimientos(INICIO, finDeMadrugada, SCL).esencial.toISOString()).toBe('2026-12-31T12:00:00.000Z');
        const p = partesLocales(vencimientos(INICIO, finDeMadrugada, SCL).esencial, SCL);
        expect(p.h).toBe(9);
    });
});

describe('cercaDeUnCorreo (filtro sin lecturas de la tarea horaria)', () => {
    it('cerca de cada vencimiento, en la zona más adelantada y en la más atrasada, sí', () => {
        for (const zona of ['Pacific/Kiritimati', 'Etc/GMT+12', SCL]) {
            const v = vencimientos(INICIO, FIN, zona);
            for (const t of Object.values(v)) {
                expect(cercaDeUnCorreo(INICIO, FIN, t)).toBe(true);
                expect(cercaDeUnCorreo(INICIO, FIN, new Date(t.getTime() + VENTANA_MS - 1))).toBe(true);
            }
        }
    });
    it('lejos de todo (mitad de la prueba entre el día 10 y el 23), no', () => {
        expect(cercaDeUnCorreo(INICIO, FIN, new Date(INICIO.getTime() + 16 * D))).toBe(false);
    });
});

describe('correosDebidos', () => {
    const v = vencimientos(INICIO, FIN, SCL);

    it('cada correo toca desde su hora y durante la ventana, no antes ni después', () => {
        expect(correosDebidos(cuenta(), new Date(v.dia2.getTime() - 1))).toEqual([]);
        expect(correosDebidos(cuenta(), v.dia2)).toEqual(['dia2']);
        expect(correosDebidos(cuenta(), new Date(v.dia2.getTime() + VENTANA_MS - 1))).toEqual(['dia2']);
        expect(correosDebidos(cuenta(), new Date(v.dia2.getTime() + VENTANA_MS))).toEqual([]);
    });

    it('un despliegue tarde no manda atrasados: a mitad de la prueba solo toca lo de esa hora', () => {
        expect(correosDebidos(cuenta(), new Date(v.faltan7.getTime() + H))).toEqual(['faltan7']);
    });

    it('ya enviado (de ESTA prueba): no se repite; de una prueba anterior, sí', () => {
        const enviados = new Set([claveCompleta('dia2', INICIO)]);
        expect(correosDebidos(cuenta({ enviados }), v.dia2)).toEqual([]);
        const deOtra = new Set([claveCompleta('dia2', new Date('2026-01-01T00:00:00Z'))]);
        expect(correosDebidos(cuenta({ enviados: deOtra }), v.dia2)).toEqual(['dia2']);
    });

    it('la serie de bienvenida es solo para quien se registró (un regalo no la recibe)', () => {
        expect(correosDebidos(cuenta({ origen: 'regalo' }), v.dia5)).toEqual([]);
        expect(correosDebidos(cuenta({ origen: null }), v.dia5)).toEqual([]);
        expect(correosDebidos(cuenta({ origen: 'regalo' }), v.faltan7)).toEqual(['faltan7']);
    });

    it('quien ya pagó no recibe «elige plan»; sí la bienvenida', () => {
        expect(correosDebidos(cuenta({ situacion: 'pago' }), v.faltan7)).toEqual([]);
        expect(correosDebidos(cuenta({ situacion: 'pago' }), v.manana)).toEqual([]);
        expect(correosDebidos(cuenta({ situacion: 'pago' }), v.dia5)).toEqual(['dia5']);
    });

    it('el del día 30 solo si de verdad pasó al acceso esencial', () => {
        expect(correosDebidos(cuenta({ situacion: 'esencial' }), v.esencial)).toEqual(['esencial']);
        expect(correosDebidos(cuenta({ situacion: 'pago' }), v.esencial)).toEqual([]);
        expect(correosDebidos(cuenta({ situacion: 'cortesia' }), v.esencial)).toEqual([]);
    });

    it('un admin no recibe nada', () => {
        for (const t of Object.values(v)) expect(correosDebidos(cuenta({ situacion: 'admin' }), t)).toEqual([]);
    });

    it('una prueba corta (desde el panel): nada de bienvenida después del fin ni avisos imposibles', () => {
        const fin = new Date(INICIO.getTime() + 4 * D);
        const vc = vencimientos(INICIO, fin, SCL);
        expect(correosDebidos(cuenta({ fin }), vc.dia5)).toEqual([]);
        expect(correosDebidos(cuenta({ fin }), vc.faltan7)).toEqual([]);
        // Se cruzan el día 2 y «mañana termina»: el aviso primero (el que llama descarta el otro).
        expect(correosDebidos(cuenta({ fin, situacion: 'prueba' }), vc.manana)).toEqual(['manana', 'dia2']);
    });

    it('con la prueba terminada solo cabe el del día 30 («mañana termina» tarde sería falso)', () => {
        const justoAntes = new Date(FIN.getTime() - 1);
        expect(correosDebidos(cuenta(), justoAntes)).toEqual(['manana']);
        expect(correosDebidos(cuenta(), FIN)).toEqual([]); // sigue en «prueba» según la situación dada
        expect(correosDebidos(cuenta({ situacion: 'esencial' }), FIN)).toEqual(['esencial']);
    });

    it('fechas al revés: nada', () => {
        expect(correosDebidos(cuenta({ inicio: FIN, fin: INICIO }), v.dia2)).toEqual([]);
    });
});
