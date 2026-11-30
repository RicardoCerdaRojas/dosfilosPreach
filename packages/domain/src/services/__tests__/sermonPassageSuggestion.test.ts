import { describe, it, expect } from 'vitest';
import { suggestSermonPassage, tidyReference } from '../sermonPassageSuggestion';

const s = (title: string, content = '') => suggestSermonPassage({ title, content });

describe('pasaje propuesto (fase 4, pedido del fundador)', () => {
    it('del título', () => {
        expect(s('El Dios que Persigue al Rebelde: Jonás 1:1-3')).toBe('Jonás 1:1-3');
        expect(s('Un cristiano en 1 pedro 2:18-25')).toBe('1 Pedro 2:18-25');
    });

    it('del pasaje de una cita (como escribe el asistente), el primero', () => {
        const texto = 'Intro con Romanos 8:28 de paso.\n\n> **Juan 14:13** — Y todo lo que pidiereis\n\nMás.\n\n> **Juan 14:14** — Si algo pidiereis';
        expect(s('Todo lo que pidiereis al Padre', texto)).toBe('Juan 14:13');
    });

    it('de un encabezado de lectura', () => {
        expect(s('Porque para siempre es su misericordia', '## Lectura del pasaje: Salmo 136:1-9\n\nTexto.')).toBe('Salmo 136:1-9');
    });

    it('el título manda sobre el texto', () => {
        expect(s('Sermón sobre Jonás 4:1-4', '> **Jonás 1:1** — otro')).toBe('Jonás 4:1-4');
    });

    it('REGLA: no toma una referencia cualquiera del texto (suele ser una cita cruzada)', () => {
        expect(s('Restaurando la adoración', 'Como dice Juan 4:24, Dios es Espíritu.')).toBeNull();
        expect(s('Una frase destacada', '> **Importante** — orar')).toBeNull();
        expect(s('Sin nada', '')).toBeNull();
    });

    it('ordena el nombre del libro', () => {
        expect(tidyReference('jonas  1:1-3')).toBe('Jonás 1:1-3');
        expect(tidyReference('Stg 3:1-5')).toBe('Stg 3:1-5');
        expect(tidyReference('apocalipsis 21:1')).toBe('Apocalipsis 21:1');
    });
});
