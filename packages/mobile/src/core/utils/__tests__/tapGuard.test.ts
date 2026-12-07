import { describe, expect, it } from '@jest/globals';

import { createTapGuard } from '../tapGuard';

describe('un toque por cosa', () => {
    it('dentro de la ventana el segundo toque no pasa; después, sí', () => {
        const guard = createTapGuard(3000);
        expect(guard.allow('s1', 1000)).toBe(true);
        expect(guard.allow('s1', 3999)).toBe(false);
        expect(guard.allow('s1', 4000)).toBe(true);
    });

    it('cada cosa tiene su ventana; liberar deja pasar en el acto', () => {
        const guard = createTapGuard(3000);
        expect(guard.allow('s1', 0)).toBe(true);
        expect(guard.allow('s2', 1)).toBe(true);
        guard.release('s1');
        expect(guard.allow('s1', 2)).toBe(true);
        expect(guard.allow('s2', 2)).toBe(false);
    });
});
