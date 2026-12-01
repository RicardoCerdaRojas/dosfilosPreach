import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { derechoEfectivo } from '../derechoEfectivo';

/**
 * La regla de qué derecho tiene una cuenta vive duplicada: el navegador aplica
 * la del dominio y el servidor (cuotas, webhook) esta copia. Si se separan, la
 * app muestra una cosa y el servidor cobra o bloquea otra. La barrera cruza el
 * borde LEYENDO el fuente, como `sanitizeParity` y `defaultFlagsParity`.
 */
const MARCA = '// @copia-desde-aqui';
const desdeLaMarca = (ruta: string): string => {
    const fuente = readFileSync(ruta, 'utf8');
    const i = fuente.indexOf(MARCA);
    if (i < 0) throw new Error(`Falta la marca «${MARCA}» en ${ruta}`);
    return fuente.slice(i);
};

describe('derechoEfectivo: functions ↔ dominio', () => {
    it('las dos copias son idénticas desde la marca', () => {
        const dominio = desdeLaMarca(join(__dirname, '../../../../domain/src/services/derechoEfectivo.ts'));
        const functions = desdeLaMarca(join(__dirname, '../derechoEfectivo.ts'));
        expect(dominio.length).toBeGreaterThan(1000);
        expect(functions).toBe(dominio);
    });

    it('la copia funciona (la Pro de abril queda en esencial)', () => {
        const cuenta = { subscription: { id: 'sub_1', planId: 'pro', status: 'past_due', lastPaymentError: { attemptedAt: new Date('2026-04-07') } } };
        expect(derechoEfectivo(cuenta, new Date('2026-12-01')).situacion).toBe('esencial');
    });
});
