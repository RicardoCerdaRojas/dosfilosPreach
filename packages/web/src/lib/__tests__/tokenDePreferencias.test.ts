import { describe, expect, it } from 'vitest';
import { capturarTokenDePreferencias, esRutaDePreferencias, tokenDePreferencias } from '../tokenDePreferencias';

describe('token de preferencias fuera de la URL (fase 3)', () => {
    it('en la página de preferencias: lo guarda y lo borra de la barra antes de la analítica', () => {
        window.history.replaceState(null, '', '/preferencias-de-correo?t=abc.def&x=1#h');
        capturarTokenDePreferencias();
        expect(tokenDePreferencias()).toBe('abc.def');
        expect(window.location.search).toBe('?x=1');
        expect(window.location.hash).toBe('#h');
        expect(esRutaDePreferencias()).toBe(true);
    });

    it('en otra ruta no toca nada', () => {
        window.history.replaceState(null, '', '/dashboard?t=otro');
        capturarTokenDePreferencias();
        expect(window.location.search).toBe('?t=otro');
        expect(esRutaDePreferencias()).toBe(false);
    });
});
