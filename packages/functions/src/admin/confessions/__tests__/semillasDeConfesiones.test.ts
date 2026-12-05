import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { CONFESSION_CATALOG } from '../catalog';
import { hasLocalSeed, loadLocalSeed } from '../loader';

/**
 * Confesiones de dominio público (2026-12-05, docs/FASE_CONFESIONES_PD_2026-12.md).
 * Hasta hoy solo los 4 credos antiguos tenían texto: la validación confesional
 * no tenía nada distintivo de ninguna tradición contra qué comparar un sermón.
 */
const ESPERADAS: Record<string, number> = {
    'westminster-confession': 172,
    'westminster-shorter-catechism': 107,
    'westminster-larger-catechism': 196,
    'london-baptist-confession-1689': 160,
    // 118: la fuente anidaba la 105 y la 109 dentro de los textos de prueba de la 104 y la 108.
    'baptist-catechism-1693': 118,
    'savoy-declaration': 159,
    'thirty-nine-articles': 39,
    'belgic-confession': 37,
    'heidelberg-catechism': 129,
    'canons-of-dort': 93,
    'augsburg-confession': 31,
};

describe('semillas de las confesiones', () => {
    it('toda confesión «sectioned» del catálogo tiene su texto; las de referencia no', () => {
        for (const c of CONFESSION_CATALOG) {
            expect(hasLocalSeed(c.id), c.id).toBe(c.sectionType === 'sectioned');
        }
        expect(CONFESSION_CATALOG).toHaveLength(18);
    });

    it('cada una con sus secciones completas, referencias únicas, orden 1..n y texto limpio', () => {
        for (const [id, n] of Object.entries(ESPERADAS)) {
            const seed = loadLocalSeed(id)!;
            expect(seed.confessionId, id).toBe(id);
            expect(seed.sections, id).toHaveLength(n);
            const refs = seed.sections.map((s) => s.sectionReference);
            expect(new Set(refs).size, id).toBe(n);
            // Los ids de Firestore salen de la referencia: tampoco pueden chocar.
            expect(new Set(refs.map((r) => r.replace(/[/]/g, '_').replace(/\s+/g, '-'))).size, id).toBe(n);
            expect(seed.sections.map((s) => s.order)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
            for (const s of seed.sections) {
                expect(s.text.length, `${id} ${s.sectionReference}`).toBeGreaterThan(15);
                expect(s.text, `${id} ${s.sectionReference}`).not.toMatch(/\[(?:[a-z]{1,2}|\d{1,3})\]|\*\*/);
            }
        }
    });

    it('los textos de prueba de la fuente llegan en OSIS (las confesiones que los traen)', () => {
        const osis = /^[1-3]?[A-Z][A-Za-z]+\.\d+(\.\d+)?(-[1-3]?[A-Z][A-Za-z]+\.\d+(\.\d+)?)?$/;
        for (const id of ['westminster-confession', 'london-baptist-confession-1689', 'westminster-shorter-catechism', 'heidelberg-catechism', 'baptist-catechism-1693']) {
            const con = loadLocalSeed(id)!.sections.filter((s) => s.proofTexts?.length);
            expect(con.length, id).toBeGreaterThan(100);
            for (const s of con) for (const v of s.proofTexts!) expect(v, `${id} ${s.sectionReference}`).toMatch(osis);
        }
        expect(loadLocalSeed('westminster-confession')!.sections[0]!.proofTexts).toContain('Rom.1.32');
        const keach = loadLocalSeed('baptist-catechism-1693')!.sections;
        expect(keach.map((s) => s.sectionReference)).toEqual(Array.from({ length: 118 }, (_, i) => `Q${i + 1}`));
        expect(keach.find((s) => s.sectionReference === 'Q105')!.question).toBe('What is the visible church?');
    });

    it('textos clave, en la traducción de dominio público', () => {
        expect(loadLocalSeed('heidelberg-catechism')!.sections[0]!.text).toMatch(/^What is thy only comfort in life and death\?/);
        expect(loadLocalSeed('london-baptist-confession-1689')!.sections[0]!.text).toMatch(/^The Holy Scripture is the only sufficient, certain, and infallible rule/);
        // Westminster de 1647 (no la revisión americana de 1788): cap. 23.3 conserva el magistrado civil.
        expect(loadLocalSeed('westminster-confession')!.sections.find((s) => s.sectionReference === '23.3')!.text).toMatch(/heresies be suppressed/);
        const aug = loadLocalSeed('augsburg-confession')!.sections;
        expect(aug.map((s) => s.sectionReference)).toEqual([...Array.from({ length: 21 }, (_, i) => String(i + 1)), 'Part I Summary', 'Part II', ...Array.from({ length: 7 }, (_, i) => String(i + 22)), 'Conclusion']);
        expect(aug.at(-1)!.text).not.toMatch(/Duke of Saxony/);
    });

    it('licencia y atribución: el compendium (Apache-2.0) lleva su aviso; Chicago no se carga', () => {
        for (const id of Object.keys(ESPERADAS)) {
            const c = CONFESSION_CATALOG.find((x) => x.id === id)!;
            expect(c.requiredAttribution?.join(' '), id).toMatch(id === 'augsburg-confession' ? /Project Gutenberg/ : /compendium \(Apache-2\.0\)/);
        }
        expect(existsSync(join(__dirname, '../data/LICENSE-compendium-Apache-2.0.txt'))).toBe(true);
        expect(CONFESSION_CATALOG.some((c) => /chicago/i.test(c.id + c.title))).toBe(false);
    });
});
