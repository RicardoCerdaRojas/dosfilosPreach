import { describe, it, expect } from 'vitest';
import { tocaAvisar, VENTANA_DE_AVISO_MS } from '../estadoDelModelo';

describe('tocaAvisar', () => {
    const ahora = new Date('2026-12-08T22:00:00Z');

    it('avisa la primera vez', () => {
        expect(tocaAvisar(null, ahora)).toBe(true);
    });

    it('no vuelve a avisar dentro de la ventana: diez cadenas caídas son un solo correo', () => {
        const haceUnRato = new Date(ahora.getTime() - 60_000);
        expect(tocaAvisar(haceUnRato, ahora)).toBe(false);
    });

    it('vuelve a avisar cuando la ventana pasó y el problema sigue', () => {
        const haceSeisHoras = new Date(ahora.getTime() - VENTANA_DE_AVISO_MS);
        expect(tocaAvisar(haceSeisHoras, ahora)).toBe(true);
    });
});
