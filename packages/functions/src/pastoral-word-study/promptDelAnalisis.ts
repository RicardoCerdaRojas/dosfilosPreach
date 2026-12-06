import type { LecturaDelLexico, LexicoConsultado } from './lexico/leerLexico';

/**
 * El prompt y la salida de `analyzeWordPastorally`, sin Firebase ni red, para
 * poder probarlos. Fase 5d de confesiones (D18, D20): el asistente lee la
 * entrada de Abbott-Smith o del BDB, y el análisis dice qué léxico se leyó de
 * verdad.
 */

export type Language = 'greek' | 'hebrew';

export interface CrossRef {
    reference: string;
    topic?: string;
    strength?: number;
}

/** La glosa curada (50 entradas, en español) cuando la palabra la tiene. */
export interface Curado {
    primaryGloss: string;
    semanticRange: string[];
    theologicalNote?: string;
    transliteration?: string;
}

export interface AnalysisOutput {
    word: { original: string; transliteration: string; lemma: string };
    gloss: { primary: string; semanticRange: string[] };
    grammaticalFunctionInVerse: string;
    resonances: Array<{ reference: string; howRelated: string }>;
    theologicalWeight: string;
    /**
     * La fuente principal de la glosa: el curado si la palabra está; si no, el
     * léxico leído; si tampoco, `none`. Los análisis anteriores a 5d dicen
     * `lsj`/`bdb` sin haber leído nada: cuenta como léxico leído solo `lexicon`.
     */
    lexiconSource: 'curated' | 'abbott-smith' | 'bdb' | 'none';
    /** El léxico que se leyó (D20). Ausente si no se leyó ninguno. */
    lexicon?: Omit<LexicoConsultado, 'ubicadaPor'>;
    language: Language;
}

export const SYSTEM_PROMPT = `Eres un asistente exegético para pastores hispanohablantes que preparan sermones.

Tu trabajo en este turno: producir un análisis pastoral de UNA palabra del pasaje original. Recibirás la glosa curada (si existe), la entrada de un léxico (si existe) y cross-references; integrarás todo en un análisis que el pastor pueda absorber rápido y usar para predicar.

REGLAS DURAS:
- Devuelve SIEMPRE JSON válido — sin Markdown, sin prosa, sin code fences.
- Todo en español.
- "grammaticalFunctionInVerse": describe la función gramatical EN ESTE verso (caso/tiempo/voz + qué hace en la oración). NO un paradigma genérico.
- "resonances": elige 2-3 de las cross-references provistas que se relacionen temáticamente con el lema. Genera un "howRelated" pastoral en español (1-2 frases) — NO copies texto del engine.
- "theologicalWeight": 2-3 frases sobre POR QUÉ esta palabra carga peso en este verso. Pastoral, no académico.
- "gloss.primary": prefiere la glosa curada cuando esté provista; si no, destílala de la entrada del léxico; si tampoco hay, del contexto.
- "gloss.semanticRange": 3-5 sentidos en español, ordenados por relevancia al verso. Si hay entrada del léxico, los sentidos salen de ella; la glosa curada solo orienta cuál pesa más en el verso.

ENTRADA DEL LÉXICO (cuando viene):
- Está en inglés: tradúcela al español con tus palabras; no copies el inglés.
- No le atribuyas al léxico nada que la entrada no diga.
- Si su rótulo dice ESQUEMA DE SENTIDOS, esa entrada no trae citas: no le atribuyas pasajes ni citas.
- Si no viene entrada del léxico, no menciones ningún léxico ni diccionario.

NO enseñes griego/hebreo. NO expliques cómo memorizar la forma. El pastor está cerrando su estudio para predicar, no estudiando para un examen.
`;

export function buildPrompt(args: {
    word: string;
    lemma: string;
    verseRef: string;
    passage: string;
    language: Language;
    curado: Curado | null;
    lexico: LecturaDelLexico | null;
    crossRefs: CrossRef[];
}): string {
    const langLabel = args.language === 'greek' ? 'griego' : 'hebreo';
    // Con léxico, el lema es el del texto (el del asistente puede venir mal: «Κύριος», λυθήσονται).
    const lema = args.lexico?.lema ?? args.lemma;
    const crossRefBlock = args.crossRefs.length === 0
        ? '(sin cross-references disponibles)'
        : args.crossRefs
            .map((p) => `- ${p.reference}${p.topic ? ` [tema: ${p.topic}]` : ''}${typeof p.strength === 'number' ? ` (strength ${p.strength.toFixed(2)})` : ''}`)
            .join('\n');
    const curadoBlock = args.curado
        ? `Glosa curada (en español):
- Glosa primaria: ${args.curado.primaryGloss || '(no provista)'}
- Rango semántico: ${args.curado.semanticRange.join('; ') || '(no provisto)'}
${args.curado.theologicalNote ? `- Nota teológica curada: ${args.curado.theologicalNote}\n` : ''}`
        : 'Glosa curada: (esta palabra no tiene glosa curada)\n';
    const lexicoBlock = args.lexico
        ? `Entrada del léxico (en inglés):\n${args.lexico.texto}\n`
        : 'Entrada del léxico: (no hay entrada para esta palabra; no menciones ningún léxico)\n';

    return `Pasaje: ${args.passage}
Verso donde aparece la palabra: ${args.verseRef}
Palabra original (${langLabel}): ${args.word}
Lema: ${lema}

${curadoBlock}
${lexicoBlock}
Cross-references disponibles del engine:
${crossRefBlock}

Produce un análisis pastoral estructurado. Schema de salida JSON:
{
  "word": {
    "original": "${args.word}",
    "transliteration": "...",
    "lemma": "${lema}"
  },
  "gloss": {
    "primary": "...",
    "semanticRange": ["...", "...", "..."]
  },
  "grammaticalFunctionInVerse": "...",
  "resonances": [
    { "reference": "Gálatas 5:1", "howRelated": "..." },
    { "reference": "Romanos 6:18", "howRelated": "..." }
  ],
  "theologicalWeight": "..."
}

Selecciona 2-3 resonancias DE LA LISTA PROVISTA (no inventes referencias). Solo el JSON.`;
}

export function safeParseJson(text: string): unknown {
    const cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
    const firstBrace = cleaned.search(/[{[]/);
    const lastBrace = Math.max(cleaned.lastIndexOf('}'), cleaned.lastIndexOf(']'));
    if (firstBrace === -1 || lastBrace === -1) {
        throw new Error('Respuesta del modelo no contiene JSON detectable.');
    }
    return JSON.parse(cleaned.substring(firstBrace, lastBrace + 1));
}

/** La respuesta del asistente, con los campos que no puede decidir él: la fuente y el léxico leído. */
export function armarAnalisis(raw: string, ctx: {
    word: string;
    lemma: string;
    transliteration: string;
    language: Language;
    curado: Curado | null;
    lexico: LecturaDelLexico | null;
}): AnalysisOutput {
    const parsed = safeParseJson(raw) as Record<string, unknown>;
    const wordObj = (parsed.word ?? {}) as Record<string, unknown>;
    const glossObj = (parsed.gloss ?? {}) as Record<string, unknown>;
    const resonancesRaw = Array.isArray(parsed.resonances) ? parsed.resonances : [];
    const { lexico, curado } = ctx;
    return {
        word: {
            original: String(wordObj.original ?? ctx.word),
            transliteration: String(wordObj.transliteration ?? curado?.transliteration ?? ctx.transliteration ?? ''),
            // El lema del texto, si se leyó el léxico: el panel muestra su entrada debajo.
            lemma: lexico?.lema ?? String(wordObj.lemma ?? ctx.lemma),
        },
        gloss: {
            primary: String(glossObj.primary ?? curado?.primaryGloss ?? ''),
            semanticRange: Array.isArray(glossObj.semanticRange)
                ? (glossObj.semanticRange as unknown[]).map((s) => String(s))
                : curado?.semanticRange ?? [],
        },
        grammaticalFunctionInVerse: String(parsed.grammaticalFunctionInVerse ?? ''),
        resonances: resonancesRaw.map((r) => {
            const o = (r ?? {}) as Record<string, unknown>;
            return { reference: String(o.reference ?? ''), howRelated: String(o.howRelated ?? '') };
        }).filter((r) => r.reference),
        theologicalWeight: String(parsed.theologicalWeight ?? ''),
        lexiconSource: curado ? 'curated' : lexico ? lexico.fuente : 'none',
        ...(lexico ? { lexicon: { fuente: lexico.fuente, idioma: lexico.idioma, claves: lexico.claves, lema: lexico.lema, estado: lexico.estado } } : {}),
        language: ctx.language,
    };
}

/**
 * El id del análisis en la caché compartida `pastoralWordAnalyses/` (D21):
 * idioma, lema del asistente, pasaje y versión (curado + léxicos). Desde 5d
 * lleva también las claves del léxico ubicado: la entrada depende de la
 * palabra y el versículo que manda el cliente, y un pedido con otro versículo
 * no debe servir ni pisar el análisis de otro.
 */
export function idDeCache(args: { language: Language; lemma: string; passageHash: string; version: string; claves?: readonly string[] }): string {
    const partes = [args.language, args.lemma, args.passageHash, args.version];
    if (args.claves?.length) partes.push(args.claves.join('.'));
    return partes.map((s) => s.replace(/__+/g, '_').replace(/\//g, '-')).join('__');
}
