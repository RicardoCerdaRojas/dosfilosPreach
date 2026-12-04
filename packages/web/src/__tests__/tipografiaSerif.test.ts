import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * `font-reading` (41 archivos: diálogos de la Facultad, planes, registro,
 * proyectos, series) nunca se vio en serif: Tailwind emitía
 * `font-family:Source Serif 4,...` sin comillas, el «4» invalida la
 * declaración y el navegador la descartaba, así que todo salía en Inter.
 * Mismo defecto que el landing (2026-12-04).
 */
const WEB = join(__dirname, '../..');

describe('tipografía serif de la app', () => {
    it('«Source Serif 4» va entre comillas en la configuración de Tailwind', () => {
        expect(readFileSync(join(WEB, 'tailwind.config.cjs'), 'utf8')).toMatch(/reading: \[\s*'"Source Serif 4"'/);
    });

    it('y la fuente se carga de Google Fonts', () => {
        expect(readFileSync(join(WEB, 'src/index.css'), 'utf8')).toMatch(/family=Source\+Serif\+4/);
    });
});
