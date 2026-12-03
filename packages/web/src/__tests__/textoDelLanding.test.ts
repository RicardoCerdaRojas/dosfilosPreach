import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Relanzamiento, fase 5: lo que el landing afirma, verdadero (plan §8 y §11).
 *
 * El landing prometía cosas apagadas o inexistentes (consejería, una
 * «biblioteca especializada» de Calvino a Bavinck, exportar a Markdown, los
 * textos BHS y NA28 cuando la app usa WLC/OSHB y SBLGNT) y nombraba la IA
 * siete veces (D8). Esta prueba recorre TODO el texto del landing, en los dos
 * idiomas, y los componentes de Astro con texto fijo.
 */
const PROHIBIDO: Array<[RegExp, string]> = [
    [/\bIA\b|\bAI\b|inteligencia artificial|artificial intelligence/i, 'la IA (D8)'],
    [/\bmodel(o|os|s)?\b/i, '«modelo» (D8)'],
    [/\bBHS\b|\bNA28\b/, 'textos que la app no usa'],
    [/markdown/i, 'un formato de exportación que no existe'],
    [/consejer|counsel|nout[eé]tic/i, 'la consejería (no se promete)'],
    [/biblioteca especializada|specialized library|corpus especializado|specialized corpus/i, 'una biblioteca común que no existe'],
    [/\bRAG\b|\bLMS\b/, 'jerga técnica'],
    [/más popular|most popular/i, 'prueba social sin respaldo'],
];

function textos(valor: unknown, ruta = ''): Array<[string, string]> {
    if (typeof valor === 'string') return [[ruta, valor]];
    if (Array.isArray(valor)) return valor.flatMap((v, i) => textos(v, `${ruta}[${i}]`));
    if (valor && typeof valor === 'object') return Object.entries(valor).flatMap(([k, v]) => textos(v, ruta ? `${ruta}.${k}` : k));
    return [];
}

function archivos(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? archivos(p) : /\.(astro|tsx?)$/.test(n) ? [p] : [];
    });
}

describe.each(['es', 'en'] as const)('el texto del landing (%s)', (lang) => {
    const landing = JSON.parse(readFileSync(join(__dirname, `../i18n/locales/${lang}/landing.json`), 'utf8'));
    const todos = textos(landing);

    it.each(PROHIBIDO)('no menciona %s', (patron) => {
        expect(todos.filter(([, t]) => patron.test(t)).map(([r]) => r)).toEqual([]);
    });

    it('los idiomas bíblicos nombran los textos que la app usa', () => {
        const lenguas = landing.pillars.lenguas.bullets.join(' ');
        expect(lenguas).toMatch(/WLC/);
        expect(lenguas).toMatch(/OSHB/);
        expect(lenguas).toMatch(/SBLGNT/);
    });

    it('los tutores son los cuatro que se ofrecen, sin consejería', () => {
        expect(landing.pillars.tutores.bullets).toHaveLength(4);
        expect(landing.mocks.tutors.areas).toHaveLength(4);
    });
});

describe('los componentes del landing con texto fijo', () => {
    const fuentes = archivos(join(__dirname, '../../../landing/src/components'));

    it.each(PROHIBIDO)('no mencionan %s', (patron) => {
        const con = fuentes.filter((f) => {
            // Solo el texto visible: comentarios fuera.
            const codigo = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|<!--[\s\S]*?-->/g, '');
            return patron.test(codigo.replace(/className=|class=/g, ''));
        });
        expect(con).toEqual([]);
    });

    it('la franja de confianza nombra los textos de base, no autores de una biblioteca vacía', () => {
        const franja = readFileSync(join(__dirname, '../../../landing/src/components/TrustStrip.astro'), 'utf8');
        expect(franja).toMatch(/SBL Greek New Testament/);
        expect(franja).not.toMatch(/Calvino|Spurgeon|Bavinck/);
    });
});
