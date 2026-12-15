import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';

import { AtrilTeclasView, bloquearOrientacion, puedeBloquearOrientacion } from '@/modules/atril-nativo/src';

/**
 * patch-package sale con 0 aunque un parche no se aplique (fuera de CI): el
 * lápiz volvería sin aviso a escribir como dedo con la palma apoyada. Esta
 * prueba falla si el parche de RNGH no está puesto.
 */
describe('parche de RNGH (palma apoyada)', () => {
    it('cada toque trae `stylus` desde el código nativo de iOS', () => {
        const tracker = readFileSync(
            join(__dirname, '../../../../../node_modules/react-native-gesture-handler/apple/RNGestureHandlerPointerTracker.m'),
            'utf8',
        );
        expect(tracker).toContain('@"stylus" : @(touch.type == UITouchTypePencil)');
    });
});

describe('módulo nativo del atril fuera de iOS (pruebas, Android, web)', () => {
    it('no hay vista ni opción de pantalla fija, y pedirla no hace nada', async () => {
        expect(AtrilTeclasView).toBeNull();
        expect(puedeBloquearOrientacion).toBe(false);
        await expect(bloquearOrientacion(true)).resolves.toBe(false);
    });
});
