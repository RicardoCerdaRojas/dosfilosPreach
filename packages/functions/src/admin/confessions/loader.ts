import apostlesSeed from './data/creed-apostles.json';
import niceneSeed from './data/creed-nicene.json';
import athanasianSeed from './data/creed-athanasian.json';
import chalcedonSeed from './data/creed-chalcedon.json';
// Confesiones de dominio público (2026-12-05): generadas por
// scripts/confesiones/convertirConfesiones.ts; no editar a mano.
import westminsterConfessionSeed from './data/westminster-confession.json';
import westminsterShorterCatechismSeed from './data/westminster-shorter-catechism.json';
import westminsterLargerCatechismSeed from './data/westminster-larger-catechism.json';
import londonBaptistConfessionB1689Seed from './data/london-baptist-confession-1689.json';
import baptistCatechismB1693Seed from './data/baptist-catechism-1693.json';
import savoyDeclarationSeed from './data/savoy-declaration.json';
import thirtyNineArticlesSeed from './data/thirty-nine-articles.json';
import belgicConfessionSeed from './data/belgic-confession.json';
import heidelbergCatechismSeed from './data/heidelberg-catechism.json';
import canonsOfDortSeed from './data/canons-of-dort.json';
import augsburgConfessionSeed from './data/augsburg-confession.json';
// Fase 5a (2026-12-05): el texto americano de Westminster, la Confesión
// Escocesa y el Abstract of Principles. Mismo generador.
import westminsterConfessionAmericanSeed from './data/westminster-confession-american.json';
import westminsterLargerCatechismAmericanSeed from './data/westminster-larger-catechism-american.json';
import scotsConfessionSeed from './data/scots-confession.json';
import abstractOfPrinciplesSeed from './data/abstract-of-principles-1858.json';
// Fase 5b (2026-12-05): Westminster en español (Monterey, 1880), generado por
// scripts/confesiones/thomson1880.ts desde la transcripción diplomática.
import westminsterConfessionAmericanEs from './data/es/westminster-confession-american.json';
import westminsterShorterCatechismEs from './data/es/westminster-shorter-catechism.json';

/**
 * Shape of the per-source seed files under `./data/`. Each file lists
 * the sections in canonical order; the loader injects ordering + ids when
 * writing to Firestore.
 *
 * Imported as JSON modules (tsconfig `resolveJsonModule: true`) so the
 * data is bundled into the compiled `dist/` output. Reading from disk
 * via `fs.readFileSync` would fail in the Firebase Functions runtime
 * because `tsc` does not copy non-`.ts` files to `outDir`.
 */
export interface SeedSectionFile {
    confessionId: string;
    language: string;
    edition: string;
    sections: SeedSection[];
}

export interface SeedSection {
    sectionReference: string;
    title?: string;
    text: string;
    question?: string;
    answer?: string;
    topics?: string[];
    /** Textos de prueba bíblicos de la fuente, en OSIS (`Rom.14.7`). */
    proofTexts?: string[];
    /**
     * Nota de la edición sobre esta sección, en el idioma del texto: qué
     * cambió y en qué año (la revisión americana de Westminster, fase 5a).
     */
    note?: string;
    /** El texto en español, si la confesión tiene traducción de dominio público. */
    es?: SeedSectionSpanish;
    order: number;
}

export interface SeedSectionSpanish {
    text: string;
    title?: string;
    question?: string;
    answer?: string;
    note?: string;
}

/** El archivo español de una confesión: misma referencia de sección que el inglés. */
export interface SpanishSeedFile {
    confessionId: string;
    language: 'es';
    edition: string;
    sections: Array<SeedSectionSpanish & { sectionReference: string; order: number }>;
}

const ESPANOL: Record<string, SpanishSeedFile> = {
    'westminster-confession-american': westminsterConfessionAmericanEs as SpanishSeedFile,
    'westminster-shorter-catechism': westminsterShorterCatechismEs as SpanishSeedFile,
};

/** La edición española de una confesión, o null. */
export function spanishEdition(confessionId: string): string | null {
    return ESPANOL[confessionId]?.edition ?? null;
}

const SEEDS: Record<string, SeedSectionFile> = {
    'apostles-creed': apostlesSeed as SeedSectionFile,
    'nicene-creed': niceneSeed as SeedSectionFile,
    'athanasian-creed': athanasianSeed as SeedSectionFile,
    'definition-of-chalcedon': chalcedonSeed as SeedSectionFile,
    'westminster-confession': westminsterConfessionSeed as SeedSectionFile,
    'westminster-shorter-catechism': westminsterShorterCatechismSeed as SeedSectionFile,
    'westminster-larger-catechism': westminsterLargerCatechismSeed as SeedSectionFile,
    'london-baptist-confession-1689': londonBaptistConfessionB1689Seed as SeedSectionFile,
    'baptist-catechism-1693': baptistCatechismB1693Seed as SeedSectionFile,
    'savoy-declaration': savoyDeclarationSeed as SeedSectionFile,
    'thirty-nine-articles': thirtyNineArticlesSeed as SeedSectionFile,
    'belgic-confession': belgicConfessionSeed as SeedSectionFile,
    'heidelberg-catechism': heidelbergCatechismSeed as SeedSectionFile,
    'canons-of-dort': canonsOfDortSeed as SeedSectionFile,
    'augsburg-confession': augsburgConfessionSeed as SeedSectionFile,
    'westminster-confession-american': westminsterConfessionAmericanSeed as SeedSectionFile,
    'westminster-larger-catechism-american': westminsterLargerCatechismAmericanSeed as SeedSectionFile,
    'scots-confession': scotsConfessionSeed as SeedSectionFile,
    'abstract-of-principles-1858': abstractOfPrinciplesSeed as SeedSectionFile,
};

export function hasLocalSeed(confessionId: string): boolean {
    return confessionId in SEEDS;
}

/**
 * La semilla, con el español de cada sección cuando lo hay. Una sección que el
 * inglés tiene y el español no (o al revés) es un error de datos: se lanza.
 */
export function loadLocalSeed(confessionId: string): SeedSectionFile | null {
    const semilla = SEEDS[confessionId];
    if (!semilla) return null;
    const es = ESPANOL[confessionId];
    if (!es) return semilla;
    const porRef = new Map(es.sections.map(({ sectionReference, order: _o, ...resto }) => [sectionReference, resto]));
    if (porRef.size !== semilla.sections.length || semilla.sections.some((s) => !porRef.has(s.sectionReference))) {
        throw new Error(`${confessionId}: las secciones en español no coinciden con las inglesas`);
    }
    return { ...semilla, sections: semilla.sections.map((s) => ({ ...s, es: porRef.get(s.sectionReference)! })) };
}
