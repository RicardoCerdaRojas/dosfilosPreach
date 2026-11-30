import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Caché de la web (fundador, 2026-11-30): Firebase servía index.html con
 * max-age=3600, y tras un despliegue el navegador seguía con la versión vieja
 * hasta una hora (el enlace compartido arreglado seguía fallando en incógnito).
 *
 * Medido en un canal de prueba: con varias reglas para una ruta, gana la
 * ÚLTIMA. Por eso `/assets/**` (archivos con hash, nunca cambian) va después
 * de `**` (todo lo demás pregunta siempre).
 */
const firebase = JSON.parse(readFileSync(join(__dirname, '../../../../firebase.json'), 'utf8'));
const app = (firebase.hosting as Array<{ target: string; headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }> }>).find((h) => h.target === 'app')!;
const cache = (source: string) => app.headers.find((h) => h.source === source)?.headers.find((x) => x.key === 'Cache-Control')?.value;

describe('caché de la web (hosting app)', () => {
    it('REGRESIÓN: la página pregunta siempre si hay versión nueva', () => {
        expect(cache('**')).toBe('no-cache');
    });

    it('los archivos con hash se guardan un año, y su regla va DESPUÉS de la general', () => {
        expect(cache('/assets/**')).toBe('public, max-age=31536000, immutable');
        const orden = app.headers.map((h) => h.source);
        expect(orden.indexOf('/assets/**')).toBeGreaterThan(orden.indexOf('**'));
    });
});
