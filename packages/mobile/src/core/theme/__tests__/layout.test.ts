import { describe, expect, it } from '@jest/globals';

import { layoutFor } from '../layout';

describe('la forma de la pantalla', () => {
    it('REGRESIÓN: el iPad de 13″ parado no parte la pantalla (el detalle quedaba apretado)', () => {
        expect(layoutFor(1032, 1376).isSplit).toBe(false);
        expect(layoutFor(1376, 1032).isSplit).toBe(true);
    });

    it('iPad de 11″: acostado, lista y detalle; parado, uno por vez', () => {
        expect(layoutFor(1194, 834)).toMatchObject({ isTablet: true, isSplit: true });
        expect(layoutFor(834, 1194)).toMatchObject({ isTablet: true, isSplit: false });
    });

    it('teléfono: nunca dividido, margen chico', () => {
        expect(layoutFor(393, 852)).toMatchObject({ isTablet: false, isSplit: false, gutter: 20 });
        expect(layoutFor(852, 393)).toMatchObject({ isTablet: false, isSplit: false });
    });

    it('iPad acostado a media pantalla (multitarea): angosto, sin dividir', () => {
        expect(layoutFor(694, 1024).isSplit).toBe(false);
    });
});
