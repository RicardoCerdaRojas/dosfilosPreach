import { describe, expect, it } from '@jest/globals';

import { RVR1960Repository } from '@/data/repositories/bible/RVR1960Repository';
import { getBookMetadata } from '@/domain/bible/utils/BibleMetadata';
import { booksByTestament, gridLayout, numbersUpTo } from '../biblePicker';

describe('booksByTestament — Antiguo y Nuevo, en el orden de llegada', () => {
    const testament = (id: string) => (id === 'mt' || id === 'jo' ? 'New' : id === 'gn' ? 'Old' : null);

    it('parte por testamento y conserva el orden', () => {
        const books = [{ id: 'gn' }, { id: 'mt' }, { id: 'jo' }];
        expect(booksByTestament(books, testament)).toEqual({ old: [{ id: 'gn' }], new: [{ id: 'mt' }, { id: 'jo' }] });
    });

    it('un libro sin testamento conocido no se esconde: va con el Antiguo', () => {
        expect(booksByTestament([{ id: '??' }], testament)).toEqual({ old: [{ id: '??' }], new: [] });
    });

    it('la RVR real: 39 y 27, Jonás (`jn`) en el Antiguo y Juan (`jo`) en el Nuevo', () => {
        const repo = new RVR1960Repository();
        const groups = booksByTestament(repo.getBooks(), (id) => getBookMetadata(id, 'RVR1960')?.testament ?? null);
        expect(groups.old).toHaveLength(39);
        expect(groups.new).toHaveLength(27);
        expect(groups.old.some((b) => b.id === 'jn')).toBe(true);
        expect(groups.new[3]?.id).toBe('jo');
        expect(groups.old[0]?.id).toBe('gn');
        expect(groups.new[0]?.id).toBe('mt');
    });
});

describe('numbersUpTo', () => {
    it('de 1 a n', () => {
        expect(numbersUpTo(3)).toEqual([1, 2, 3]);
        expect(numbersUpTo(1)).toEqual([1]);
    });

    it('cero o negativo, nada; fracción, hacia abajo', () => {
        expect(numbersUpTo(0)).toEqual([]);
        expect(numbersUpTo(-2)).toEqual([]);
        expect(numbersUpTo(2.9)).toEqual([1, 2]);
    });
});

describe('gridLayout — la grilla llena el ancho', () => {
    it('cuántas caben y de qué ancho', () => {
        // (400 + 8) / (54 + 8) = 6,58 → 6 columnas; (400 - 40) / 6 = 60.
        expect(gridLayout(400, 54, 8)).toEqual({ columns: 6, cell: 60 });
    });

    it('justo al límite entra una más', () => {
        // 6 celdas de 54 y 5 huecos de 8 son 364.
        expect(gridLayout(364, 54, 8)).toEqual({ columns: 6, cell: 54 });
        expect(gridLayout(363, 54, 8)).toEqual({ columns: 5, cell: 66 });
    });

    it('nunca menos de una columna', () => {
        expect(gridLayout(30, 54, 8)).toEqual({ columns: 1, cell: 30 });
    });

    it('una celda sin ancho mínimo no divide por cero: una columna entera', () => {
        expect(gridLayout(100, 0, 0)).toEqual({ columns: 1, cell: 100 });
    });

    it('sin medir todavía, sin ancho', () => {
        expect(gridLayout(0, 54, 8)).toEqual({ columns: 1, cell: 0 });
        expect(gridLayout(-5, 54, 8)).toEqual({ columns: 1, cell: 0 });
    });
});
