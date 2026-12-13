import { describe, expect, it } from 'vitest';
import { normalizeSermonHeadings } from '../sermonHeadings';
import { extractSectionsWithBody } from '../sermonSections';
import { buildReadingBlocks } from '../sermonReading';
import reales from './fixtures/sermonesConTitulosH1.json';
import sinH2 from './fixtures/sermonesSinH2.json';

/**
 * Esqueletos (títulos + «texto») de los 6 sermones de producción que traían
 * `#` (2026-12-06): 5 todavía así y el de Esdras 4 antes de corregirlo a mano.
 */
const R = reales as Record<string, string>;
const titulos = (md: string) => md.split('\n').filter((l) => /^#/.test(l));
const movimientos = (md: string) => extractSectionsWithBody(md).filter((s) => s.title).map((s) => s.title);

describe('normalizeSermonHeadings — la regla D1', () => {
    it('con `##` y sin ningún `#`, el texto queda idéntico (los sermones del asistente)', () => {
        const delAsistente = 'Intro\n\n### Contexto\n\ntexto\n\n## Punto I\n\n### Exposición\n\ntexto\n\n#### hondo\n\n## Conclusión';
        expect(normalizeSermonHeadings(delAsistente)).toBe(delAsistente);
        expect(normalizeSermonHeadings('')).toBe('');
    });

    it('con un solo `##` y varios `###`, el `##` sigue siendo el movimiento: nada cambia', () => {
        const md = '## Único movimiento\n\n### a\n\ntexto\n\n### b';
        expect(normalizeSermonHeadings(md)).toBe(md);
    });

    it('sin títulos, el texto queda idéntico', () => {
        expect(normalizeSermonHeadings('solo texto\n\n**negrita**\n\n#hashtag')).toBe('solo texto\n\n**negrita**\n\n#hashtag');
    });

    it('sin `#` ni `##`: el nivel más alto que se repite es el movimiento (`###` → `##`, `####` → `###`)', () => {
        expect(normalizeSermonHeadings('### Introducción\n\n#### Contexto\n\ntexto\n\n### I. Uno\n\n#### Lectura\n\n### Conclusión')).toBe(
            '## Introducción\n\n### Contexto\n\ntexto\n\n## I. Uno\n\n### Lectura\n\n## Conclusión',
        );
        expect(normalizeSermonHeadings('texto\n\n#### A\n\n#### B\n\n###### hondo')).toBe('texto\n\n## A\n\n## B\n\n#### hondo');
    });

    it('sin `#` ni `##` y un solo título: ese título es el movimiento', () => {
        expect(normalizeSermonHeadings('texto\n\n### Único\n\nmás')).toBe('texto\n\n## Único\n\nmás');
    });

    it('un solo `#` en la primera línea es el título repetido: se quita y lo demás queda igual', () => {
        const md = '\n# Título repetido\n\n## Introducción\n\ntexto\n\n### Contexto\n\n## Punto I';
        expect(normalizeSermonHeadings(md)).toBe('## Introducción\n\ntexto\n\n### Contexto\n\n## Punto I');
    });

    it('`#` como movimiento: `#` → `##`, `##` → `###`, `###` → `####`', () => {
        expect(normalizeSermonHeadings('# I. Uno\n\n## A. sub\n\n### hondo\n\n# II. Dos')).toBe('## I. Uno\n\n### A. sub\n\n#### hondo\n\n## II. Dos');
    });

    it('un `#` suelto entre `##` que se repiten es otro movimiento; los `##` no bajan', () => {
        expect(normalizeSermonHeadings('## 1. Uno\n\n## 2. Dos\n\n### sub\n\n# Cierre')).toBe('## 1. Uno\n\n## 2. Dos\n\n### sub\n\n## Cierre');
    });

    it('un `#` que no es la primera línea y nada se repite: es el movimiento', () => {
        expect(normalizeSermonHeadings('texto\n\n# Único\n\n## sub')).toBe('texto\n\n## Único\n\n### sub');
    });

    it('no toca lo que va dentro de un bloque de código, ni el texto', () => {
        const md = '# I. Uno\n\n```\n# no es título\n```\n\nUn #hashtag y **negrita**.\n\n# II. Dos';
        expect(normalizeSermonHeadings(md)).toBe('## I. Uno\n\n```\n# no es título\n```\n\nUn #hashtag y **negrita**.\n\n## II. Dos');
    });

    it('`#` sin espacio («#tema») no es título', () => {
        const md = '#tema\n\n## Uno\n\n## Dos';
        expect(normalizeSermonHeadings(md)).toBe(md);
    });

    it('REVISIÓN: el cerco cierra solo con el mismo carácter y largo; «```x``` nota» no abre bloque', () => {
        const largo = '````md\n```\n# no es título\n````\n\n# Real\n\n# Otro';
        expect(normalizeSermonHeadings(largo)).toBe('````md\n```\n# no es título\n````\n\n## Real\n\n## Otro');
        expect(normalizeSermonHeadings('```x``` nota\n# A\n# B\n## C')).toBe('```x``` nota\n## A\n## B\n### C');
        expect(normalizeSermonHeadings('```\n# a\n```js\n# b\n```\n# A\n# B')).toBe('```\n# a\n```js\n# b\n```\n## A\n## B');
        expect(normalizeSermonHeadings('~~~\n# dentro\n```\n# dentro\n~~~\n# A\n# B')).toBe('~~~\n# dentro\n```\n# dentro\n~~~\n## A\n## B');
    });

    it('REVISIÓN: quitado el título repetido, lo demás sigue la regla (solo `###` → movimientos)', () => {
        expect(normalizeSermonHeadings('# Título\n\n### Punto 1\n\ntexto\n\n### Punto 2\n\n#### hondo')).toBe('### Punto 1\n\ntexto\n\n### Punto 2\n\n#### hondo'.replace(/### Punto/g, '## Punto').replace('#### hondo', '### hondo'));
        expect(normalizeSermonHeadings('# Título\n\nsolo texto')).toBe('solo texto');
    });

    it('REVISIÓN: CRLF se conserva, también en los títulos; la secuencia de cierre y la sangría no son texto', () => {
        expect(normalizeSermonHeadings('# Uno\r\nTexto\r\n# Dos\r\n')).toBe('## Uno\r\nTexto\r\n## Dos\r\n');
        expect(normalizeSermonHeadings('  # A #\n# B ##\n## C# sostenido')).toBe('## A\n## B\n### C# sostenido');
    });

    it('nunca pasa de `######`', () => {
        expect(normalizeSermonHeadings('# A\n\n# B\n\n###### hondo')).toBe('## A\n\n## B\n\n###### hondo');
    });
});

describe('los 6 sermones reales con `#`', () => {
    it('ninguno deja un `#` suelto, y los movimientos son los que el pastor escribió', () => {
        expect(Object.keys(R)).toHaveLength(6);
        for (const [nombre, md] of Object.entries(R)) {
            const n = normalizeSermonHeadings(md);
            expect(titulos(n).some((t) => /^#\s/.test(t)), nombre).toBe(false);
            // El texto no cambia: solo las líneas de título.
            const texto = (x: string) => x.split('\n').filter((l) => !/^#{1,6}\s/.test(l)).join('\n').trim();
            expect(texto(n), nombre).toBe(texto(md));
        }
    });

    it('Esdras 4 (antes de corregir): 5 movimientos, como quedó corregido a mano', () => {
        expect(movimientos(R['El Dios que tiene la última palabra (antes de corregir)']!)).toEqual([
            'Introducción',
            'I. Recordar que la oposición a la obra de Dios es persistente (vv. 6-10)',
            'II. Recordar que la oposición a la obra de Dios tuerce la verdad (vv. 11-16)',
            'III. Recordar que la oposición a la obra de Dios no tiene la última palabra (vv. 17-24)',
            'Conclusión',
        ]);
    });

    it('título repetido arriba (Matrimonios): se quita y quedan Introducción, los 3 puntos y la Conclusión', () => {
        const m = movimientos(R['Matrimonios que Testifican: El Poder de la Piedad en 1 Pedro 3']!);
        expect(m[0]).toBe('Introducción');
        expect(m.filter((t) => /^Punto I+:/.test(t))).toHaveLength(3);
        expect(m).toContain('Conclusión');
        expect(m).not.toContain('El Matrimonio Que Predica: Belleza, Honor y Oración en Un Mundo Hostil');
    });

    it('`#` suelto al final (La muerte): los 5 puntos más el Cierre', () => {
        const m = movimientos(R['La muerte desde los ojos de Dios']!);
        expect(m).toHaveLength(6);
        expect(m.at(-1)).toBe('Cierre pastoral sugerido');
    });

    it('`#` como movimiento (reconciliación, oración, conocimiento): los `#` son los movimientos y los `##` subtítulos que la tablet reconoce', () => {
        for (const nombre of ['Una perspectiva bíblica para la reconciliación', 'Una oración genuina pero incompleta', 'Cuando el conocimiento de Cristo no transforma nuestra vida juntos']) {
            const md = R[nombre]!;
            const h1 = md.split('\n').filter((l) => /^#\s/.test(l)).map((l) => l.replace(/^#\s+/, '').trim());
            expect(movimientos(md), nombre).toEqual(h1);
            for (const s of extractSectionsWithBody(md)) {
                const bloques = buildReadingBlocks(s.body) as Array<{ kind?: string; text?: string }>;
                expect(bloques.some((b) => /^#/.test(b.text ?? '')), `${nombre} / ${s.title}`).toBe(false);
            }
        }
    });
});

const S = sinH2 as Record<string, string>;

describe('los 15 sermones reales sin `#` ni `##` (2026-12-13)', () => {
    it('cada uno sale con movimientos `##` y el texto no cambia', () => {
        expect(Object.keys(S)).toHaveLength(15);
        for (const [nombre, md] of Object.entries(S)) {
            // Ningún bloque sin título se traga un título: cada título del
            // nivel de movimiento es un movimiento.
            for (const s of extractSectionsWithBody(md).filter((x) => !x.title)) {
                expect(s.body, nombre).not.toMatch(/^ {0,3}#{1,6}\s/m);
            }
            expect(movimientos(md).length, nombre).toBeGreaterThanOrEqual(1);
            const n = normalizeSermonHeadings(md);
            expect(titulos(n).some((t) => /^##\s/.test(t)), nombre).toBe(true);
            const texto = (x: string) => x.split('\n').filter((l) => !/^ {0,3}#{1,6}\s/.test(l)).join('\n').trim();
            expect(texto(n), nombre).toBe(texto(md));
        }
    });

    it('Esdras 5 («¿Quién ha dado la orden…?»): Introducción, los 3 puntos y la Conclusión; los subtítulos quedan dentro', () => {
        const md = S['¿Quién ha dado la orden de edificar esta casa?']!;
        expect(movimientos(md)).toEqual([
            'Introducción',
            'I. La Palabra de Dios reanima la obra (5:1-5)',
            'II. La providencia de Dios defiende la obra (5:6–6:12)',
            'III. La orden de Dios termina la obra (6:13-15)',
            'Conclusión',
        ]);
        const intro = extractSectionsWithBody(md)[0]!;
        expect(intro.body).toMatch(/^### Ilustración de apertura/);
        expect(intro.body).toContain('### Proposición homilética');
    });

    it('la serie de Esdras: cada sermón empieza en Introducción y termina en Conclusión', () => {
        for (const nombre of ['El Dios que despierta a su pueblo', 'Cada uno en su lugar: El Dios que reúne a su pueblo', 'Restaurando la adoración a la manera de Dios', 'Una respuesta ante la oposición y el desánimo', 'Porque para siempre es su misericordia']) {
            const m = movimientos(S[nombre]!);
            expect(m[0], nombre).toBe('Introducción');
            expect(m.at(-1), nombre).toBe('Conclusión');
        }
    });
});
