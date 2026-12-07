import { describe, expect, it } from '@jest/globals';

import { RVR1960Repository } from '@/data/repositories/bible/RVR1960Repository';
import { HISTORY_MAX, adjacentChapter, peekJump, popJump, recordJump } from '../bibleNavigation';

const at = (book: string, chapter: number) => ({ book, chapter });

describe('recordJump — el historial anota de dónde se salió', () => {
    it('un salto anota el lugar de partida', () => {
        expect(recordJump([], at('JOH', 3), at('ROM', 8))).toEqual([at('JOH', 3)]);
        expect(recordJump([at('GEN', 1)], at('JOH', 3), at('ROM', 8))).toEqual([at('GEN', 1), at('JOH', 3)]);
    });

    it('saltar dentro del mismo capítulo no anota (volver sería quedarse)', () => {
        expect(recordJump([at('GEN', 1)], at('JOH', 3), at('JOH', 3))).toEqual([at('GEN', 1)]);
    });

    it('otro capítulo del mismo libro sí es un salto', () => {
        expect(recordJump([], at('JOH', 3), at('JOH', 4))).toEqual([at('JOH', 3)]);
    });

    it('el mismo capítulo dos veces seguidas se anota una vez, con el versículo de la última salida', () => {
        expect(recordJump([at('JOH', 3)], at('JOH', 3), at('ROM', 8))).toEqual([at('JOH', 3)]);
        expect(
            recordJump([at('GEN', 1), { ...at('JOH', 3), verse: 2 }], { ...at('JOH', 3), verse: 16 }, at('ROM', 8)),
        ).toEqual([at('GEN', 1), { ...at('JOH', 3), verse: 16 }]);
    });

    it('anota el versículo que se estaba leyendo', () => {
        expect(recordJump([], { ...at('ROM', 8), verse: 28 }, at('EPH', 1))).toEqual([{ ...at('ROM', 8), verse: 28 }]);
    });

    it('con el tope lleno se pierde el más viejo', () => {
        const full = Array.from({ length: HISTORY_MAX }, (_, i) => at('PSA', i + 1));
        const next = recordJump(full, at('JOH', 3), at('ROM', 8));
        expect(next).toHaveLength(HISTORY_MAX);
        expect(next[0]).toEqual(at('PSA', 2));
        expect(next[HISTORY_MAX - 1]).toEqual(at('JOH', 3));
    });

    it('el tope es diez y se puede pedir otro', () => {
        expect(HISTORY_MAX).toBe(10);
        expect(recordJump([at('A', 1), at('B', 1)], at('C', 1), at('D', 1), 2)).toEqual([at('B', 1), at('C', 1)]);
    });

    it('no toca la pila que recibe', () => {
        const stack = [at('GEN', 1)];
        recordJump(stack, at('JOH', 3), at('ROM', 8));
        recordJump(stack, at('JOH', 3), at('JOH', 3));
        expect(stack).toEqual([at('GEN', 1)]);
    });
});

describe('popJump / peekJump — atrás', () => {
    const here = at('ROM', 8);

    it('saca el último', () => {
        expect(popJump([at('GEN', 1), at('JOH', 3)], here)).toEqual({ entry: at('JOH', 3), rest: [at('GEN', 1)] });
        expect(peekJump([at('GEN', 1), at('JOH', 3)], here)).toEqual(at('JOH', 3));
    });

    it('con la pila vacía no hay a dónde volver', () => {
        expect(popJump([], here)).toEqual({ entry: null, rest: [] });
        expect(peekJump([], here)).toBeNull();
    });

    it('si ya se volvió con las flechas, ese lugar se salta', () => {
        // Juan 3 → Romanos 8 (salto) y de vuelta a Juan 3 con las flechas.
        const stack = [at('GEN', 1), { ...at('JOH', 3), verse: 16 }];
        expect(peekJump(stack, at('JOH', 3))).toEqual(at('GEN', 1));
        expect(popJump(stack, at('JOH', 3))).toEqual({ entry: at('GEN', 1), rest: [] });
    });

    it('si todo lo anotado es donde se está, no hay a dónde volver', () => {
        expect(peekJump([at('JOH', 3), at('JOH', 3)], at('JOH', 3))).toBeNull();
        expect(popJump([at('JOH', 3)], at('JOH', 3))).toEqual({ entry: null, rest: [] });
    });

    it('lo que está debajo del destino se queda', () => {
        expect(popJump([at('JOH', 3), at('GEN', 1), at('ROM', 8)], here)).toEqual({
            entry: at('GEN', 1),
            rest: [at('JOH', 3)],
        });
    });
});

describe('adjacentChapter — pasar de capítulo cruzando libros', () => {
    const books = [
        { id: 'a', chapters: 3 },
        { id: 'b', chapters: 1 },
        { id: 'c', chapters: 2 },
    ];

    it('dentro del libro', () => {
        expect(adjacentChapter(books, 'a', 1, 1)).toEqual({ bookId: 'a', chapter: 2 });
        // El último capítulo del libro se lee antes de pasar al siguiente.
        expect(adjacentChapter(books, 'a', 2, 1)).toEqual({ bookId: 'a', chapter: 3 });
        expect(adjacentChapter(books, 'a', 2, -1)).toEqual({ bookId: 'a', chapter: 1 });
        expect(adjacentChapter(books, 'a', 3, -1)).toEqual({ bookId: 'a', chapter: 2 });
    });

    it('al final del libro sigue el próximo; al principio, el final del anterior', () => {
        expect(adjacentChapter(books, 'a', 3, 1)).toEqual({ bookId: 'b', chapter: 1 });
        expect(adjacentChapter(books, 'b', 1, 1)).toEqual({ bookId: 'c', chapter: 1 });
        expect(adjacentChapter(books, 'c', 1, -1)).toEqual({ bookId: 'b', chapter: 1 });
        expect(adjacentChapter(books, 'b', 1, -1)).toEqual({ bookId: 'a', chapter: 3 });
    });

    it('antes de Génesis 1 y después de Apocalipsis 22 no hay nada', () => {
        expect(adjacentChapter(books, 'a', 1, -1)).toBeNull();
        expect(adjacentChapter(books, 'c', 2, 1)).toBeNull();
    });

    it('un libro desconocido o un vecino vacío no llevan a ningún lado', () => {
        expect(adjacentChapter(books, 'z', 1, 1)).toBeNull();
        expect(adjacentChapter([{ id: 'a', chapters: 1 }, { id: 'e', chapters: 0 }], 'a', 1, 1)).toBeNull();
    });

    it('la RVR real: después de Juan 21, Hechos 1; antes de Mateo 1, Malaquías 4', () => {
        const books = new RVR1960Repository().getBooks();
        expect(adjacentChapter(books, 'jo', 21, 1)).toEqual({ bookId: 'act', chapter: 1 });
        expect(adjacentChapter(books, 'mt', 1, -1)).toEqual({ bookId: 'ml', chapter: 4 });
    });
});
