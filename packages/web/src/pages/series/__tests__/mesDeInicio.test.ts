import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mesDeInicio } from '../utils/mesDeInicio';

/**
 * Dos series de producción (enero y febrero de 2026) tienen `startDate: null`;
 * el Planificador pintaba «INVALID DATE» en sus tarjetas.
 */
describe('mesDeInicio', () => {
    it('una fecha válida da su mes y año en el idioma pedido', () => {
        const ago = new Date(2026, 7, 23);
        expect(mesDeInicio(ago, 'es')).toBe(ago.toLocaleDateString('es', { month: 'short', year: 'numeric' }));
        expect(mesDeInicio(ago, 'en', 'long')).toBe('August 2026');
        expect(mesDeInicio('2026-08-23T12:00:00Z', 'es')).not.toBeNull();
    });

    it('sin fecha, o con una que no es fecha, devuelve null (nunca «Invalid Date»)', () => {
        for (const v of [null, undefined, '', 'no es fecha', new Date('x'), Number.NaN]) {
            expect(mesDeInicio(v as never, 'es')).toBeNull();
        }
    });

    it('la lista y el detalle del Planificador lo usan', () => {
        const lista = readFileSync(join(__dirname, '../SeriesList.tsx'), 'utf8');
        const detalle = readFileSync(join(__dirname, '../SeriesDetail.tsx'), 'utf8');
        expect(lista).toMatch(/mesDeInicio\(item\.startDate[^)]*\) \?\? t\('detail\.header\.noStart'\)/);
        expect(lista).not.toMatch(/new Date\(item\.startDate\)/);
        expect(detalle).toMatch(/mesDeInicio\(series\.startDate/);
    });
});
