import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { armarAnalisis, buildPrompt, SYSTEM_PROMPT } from '../promptDelAnalisis';
import type { LecturaDelLexico } from '../lexico/leerLexico';

const lexico: LecturaDelLexico = {
    fuente: 'bdb', idioma: 'he', claves: ['5971a'], lema: 'עַם', estado: 'esquema', ubicadaPor: 'forma',
    texto: '[BDB (1906) — ESQUEMA DE SENTIDOS (esta entrada no trae citas)]\nעַם n.m. people',
};
const curado = { primaryGloss: 'pueblo', semanticRange: ['pueblo', 'nación'], theologicalNote: 'pueblo del pacto', transliteration: 'ʿam' };
const base = { word: 'עַמֵּךְ', lemma: 'עַם', verseRef: 'Rut 1:16', passage: 'Rut 1:16-17', language: 'hebrew' as const, crossRefs: [] };
const respuesta = JSON.stringify({
    word: { original: 'עַמֵּךְ', transliteration: 'ʿammēk', lemma: 'עַם' },
    gloss: { primary: 'pueblo', semanticRange: ['pueblo', 'parentela'] },
    grammaticalFunctionInVerse: 'sujeto',
    resonances: [{ reference: 'Éxodo 6:7', howRelated: 'pacto' }, { reference: '', howRelated: 'sin ref' }],
    theologicalWeight: 'peso',
    lexiconSource: 'lsj', // el asistente no decide la fuente
});

describe('prompt del análisis pastoral (5d, D18)', () => {
    it('lleva la entrada del léxico con su rótulo y el lema del texto', () => {
        const prompt = buildPrompt({ ...base, curado: null, lexico });
        expect(prompt).toContain('Entrada del léxico (en inglés; lema del texto: עַם):\n[BDB (1906) — ESQUEMA DE SENTIDOS');
        expect(prompt).toContain('Glosa curada: (esta palabra no está en el léxico curado)');
    });

    it('sin léxico lo dice y pide no mencionar ninguno', () => {
        expect(buildPrompt({ ...base, curado, lexico: null })).toContain('Entrada del léxico: (no hay entrada para esta palabra; no menciones ningún léxico)');
    });

    it('con curado y léxico, los dos', () => {
        const prompt = buildPrompt({ ...base, curado, lexico });
        expect(prompt).toContain('- Glosa primaria: pueblo');
        expect(prompt).toContain('- Nota teológica curada: pueblo del pacto');
        expect(prompt).toContain('עַם n.m. people');
    });

    it('las reglas: español, no copiar inglés, no atribuirle al léxico lo que no dice ni citas a un esquema', () => {
        expect(SYSTEM_PROMPT).toMatch(/tradúcela al español/);
        expect(SYSTEM_PROMPT).toMatch(/No le atribuyas al léxico nada que la entrada no diga/);
        expect(SYSTEM_PROMPT).toMatch(/ESQUEMA DE SENTIDOS, esa entrada no trae citas/);
        expect(SYSTEM_PROMPT).toMatch(/los sentidos salen de ella/);
    });
});

describe('armarAnalisis (5d, D20): la fuente la pone el servidor, no el asistente', () => {
    it('con léxico y sin curado: la fuente es el léxico y el análisis guarda qué se leyó (sin el texto)', () => {
        const a = armarAnalisis(respuesta, { word: base.word, lemma: base.lemma, transliteration: '', language: 'hebrew', curado: null, lexico });
        expect(a.lexiconSource).toBe('bdb');
        expect(a.lexicon).toEqual({ fuente: 'bdb', idioma: 'he', claves: ['5971a'], lema: 'עַם', estado: 'esquema' });
        expect(a.resonances).toEqual([{ reference: 'Éxodo 6:7', howRelated: 'pacto' }]);
    });

    it('con curado: la fuente es el curado y el léxico sigue registrado', () => {
        const a = armarAnalisis(respuesta, { word: base.word, lemma: base.lemma, transliteration: '', language: 'hebrew', curado, lexico });
        expect(a.lexiconSource).toBe('curated');
        expect(a.lexicon?.fuente).toBe('bdb');
    });

    it('sin nada: `none` y sin `lexicon` (Firestore no acepta undefined)', () => {
        const a = armarAnalisis(respuesta, { word: base.word, lemma: base.lemma, transliteration: '', language: 'hebrew', curado: null, lexico: null });
        expect(a.lexiconSource).toBe('none');
        expect('lexicon' in a).toBe(false);
    });

    it('la clave de caché sube de versión (D21): los análisis sin léxico no se reusan', () => {
        const fuente = readFileSync(resolve(__dirname, '../analyzeWordPastorally.ts'), 'utf8');
        expect(fuente).toMatch(/buildCacheId\(\{ language, lemma, passageHash, curatedVersion: cacheVersion \}\)/);
        expect(fuente).toMatch(/const VERSION_DE_LEXICOS = 'lex1'/);
    });
});
