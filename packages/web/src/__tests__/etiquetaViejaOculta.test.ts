import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * La etiqueta vieja «AI Generated» (D8) no se muestra en ninguna vista del
 * sermón: tarjeta, lista, detalle, página pública (la ve la congregación) y
 * vista previa del editor. Solo los editores de etiquetas la muestran, para
 * que el pastor pueda quitarla.
 */
const SRC = join(__dirname, '..');
function archivos(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) return n === '__tests__' ? [] : archivos(p);
        return /\.tsx$/.test(n) ? [p] : [];
    });
}

describe('etiqueta vieja oculta', () => {
    it('ninguna vista recorre las etiquetas del sermón sin filtrarlas', () => {
        const crudas = archivos(SRC).filter((f) => /\bsermon\.tags\.map\(/.test(readFileSync(f, 'utf8')));
        expect(crudas).toEqual([]);
    });

    it('la página pública y la vista previa del editor usan etiquetasVisibles', () => {
        expect(readFileSync(join(SRC, 'pages/public/sermon.tsx'), 'utf8')).toMatch(/etiquetasVisibles\(sermon\.tags\)\.map/);
        expect(readFileSync(join(SRC, 'components/sermons/sermon-form.tsx'), 'utf8')).toMatch(/tags=\{etiquetasVisibles\(tags\)\}/);
    });
});
