/**
 * Las 11 confesiones de dominio público como libros de la biblioteca de la
 * plataforma (`__system__`), consultables y citables por todos (fase 4 de
 * docs/FASE_CONFESIONES_PD_2026-12.md, aprobada 2026-12-05).
 *
 * Sale, por confesión, lo que pide `scripts/ingerir-dominio-publico.mjs`:
 *   - `<id>.md`: el texto en markdown anclado, un `## ` por sección con su
 *     cita («WCF 1.1»), el título, el texto y los textos de prueba legibles
 *     («Romans 1:19-20»), que el indexador convierte en claves de pasaje.
 *   - `<id>.json`: la ficha (licencia, atribución, cita), tomada del catálogo
 *     de confesiones: una sola fuente para la validación y la biblioteca.
 *
 *   npx tsx scripts/confesiones/librosDeConfesiones.ts <carpeta-de-salida>
 *
 * No escribe en producción. La carga es, por libro y con OK:
 *   node scripts/ingerir-dominio-publico.mjs <id>.json <id>.md --aplicar
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFESSION_CATALOG, type CatalogEntry } from '../../src/admin/confessions/catalog';
import { loadLocalSeed, type SeedSection, type SeedSectionFile } from '../../src/admin/confessions/loader';

/** Las 11 de la fase 1 (los credos ya tenían texto; Chicago tiene derechos reservados). */
export const CONFESIONES_DE_LA_BIBLIOTECA = [
    'westminster-confession',
    'westminster-shorter-catechism',
    'westminster-larger-catechism',
    'london-baptist-confession-1689',
    'baptist-catechism-1693',
    'savoy-declaration',
    'thirty-nine-articles',
    'belgic-confession',
    'heidelberg-catechism',
    'canons-of-dort',
    'augsburg-confession',
] as const;

/**
 * El autor, en la forma que da una buena clave de cita: la cita se arma con el
 * apellido (`apellidoDelAutor`: lo de antes de la coma, o la última palabra),
 * así «(Westminster, WCF 1.1)» y no «(Assembly, …)».
 */
export const AUTORES: Readonly<Record<(typeof CONFESIONES_DE_LA_BIBLIOTECA)[number], string>> = {
    'westminster-confession': 'Assembly of Divines at Westminster',
    'westminster-shorter-catechism': 'Assembly of Divines at Westminster',
    'westminster-larger-catechism': 'Assembly of Divines at Westminster',
    'london-baptist-confession-1689': 'Particular Baptist churches of London',
    'baptist-catechism-1693': 'Keach, Benjamin',
    'savoy-declaration': 'Congregational elders meeting at the Savoy',
    'thirty-nine-articles': 'Convocation of the Church of England',
    'belgic-confession': 'de Brès, Guido',
    'heidelberg-catechism': 'Ursinus, Zacharias; Olevianus, Caspar',
    'canons-of-dort': 'Synod of Dort',
    'augsburg-confession': 'Melanchthon, Philipp',
};

/** Prefijo de los libros de dominio público de la plataforma (como `pd-jfb-1871`). */
export const idDelLibro = (confessionId: string) => `pd-${confessionId}`;

/**
 * Nombre inglés de cada libro OSIS, en una grafía que reconoce `refsDeTexto`.
 * Crónicas y Tesalonicenses van abreviados: el nombre entero recién lo
 * reconoce el canon de este mismo cambio, y así el índice no depende del
 * despliegue para estos libros.
 */
export const NOMBRE_INGLES: Readonly<Record<string, string>> = {
    Gen: 'Genesis', Exod: 'Exodus', Lev: 'Leviticus', Num: 'Numbers', Deut: 'Deuteronomy',
    Josh: 'Joshua', Judg: 'Judges', Ruth: 'Ruth', '1Sam': '1 Samuel', '2Sam': '2 Samuel',
    '1Kgs': '1 Kings', '2Kgs': '2 Kings', '1Chr': '1 Chron', '2Chr': '2 Chron',
    Ezra: 'Ezra', Neh: 'Nehemiah', Esth: 'Esther', Job: 'Job', Ps: 'Psalm', Prov: 'Proverbs',
    Eccl: 'Ecclesiastes', Song: 'Song of Solomon', Isa: 'Isaiah', Jer: 'Jeremiah',
    Lam: 'Lamentations', Ezek: 'Ezekiel', Dan: 'Daniel', Hos: 'Hosea', Joel: 'Joel',
    Amos: 'Amos', Obad: 'Obadiah', Jonah: 'Jonah', Mic: 'Micah', Nah: 'Nahum',
    Hab: 'Habakkuk', Zeph: 'Zephaniah', Hag: 'Haggai', Zech: 'Zechariah', Mal: 'Malachi',
    Matt: 'Matthew', Mark: 'Mark', Luke: 'Luke', John: 'John', Acts: 'Acts', Rom: 'Romans',
    '1Cor': '1 Corinthians', '2Cor': '2 Corinthians', Gal: 'Galatians', Eph: 'Ephesians',
    Phil: 'Philippians', Col: 'Colossians', '1Thess': '1 Thess',
    '2Thess': '2 Thess', '1Tim': '1 Timothy', '2Tim': '2 Timothy', Titus: 'Titus',
    Phlm: 'Philemon', Heb: 'Hebrews', Jas: 'James', '1Pet': '1 Peter', '2Pet': '2 Peter',
    '1John': '1 John', '2John': '2 John', '3John': '3 John', Jude: 'Jude', Rev: 'Revelation',
};

interface Punto { libro: string; capitulo: string; versiculo?: string }

function punto(osis: string): Punto | null {
    const [libro, capitulo, versiculo, ...resto] = osis.split('.');
    if (!libro || !NOMBRE_INGLES[libro] || !capitulo || !/^\d+$/.test(capitulo) || resto.length) return null;
    if (versiculo !== undefined && !/^\d+$/.test(versiculo)) return null;
    return { libro, capitulo, versiculo };
}

const enTexto = (p: Punto) => `${NOMBRE_INGLES[p.libro]} ${p.capitulo}${p.versiculo ? `:${p.versiculo}` : ''}`;

/**
 * «Rom.1.19-Rom.1.20» → «Romans 1:19-20»; «Ps.19.1-Ps.20.3» → «Psalm 19:1-20:3»;
 * «Isa.53» → «Isaiah 53». Una referencia que no se entiende sale tal cual: se
 * lee igual, y la prueba de las claves la delata.
 */
export function textoDePrueba(osis: string): string {
    const [ini, fin, ...resto] = osis.split('-');
    const a = ini ? punto(ini) : null;
    if (!a || resto.length) return osis;
    if (fin === undefined) return enTexto(a);
    const b = punto(fin);
    if (!b) return osis;
    if (b.libro !== a.libro) return `${enTexto(a)} - ${enTexto(b)}`;
    if (!a.versiculo && !b.versiculo) return `${enTexto(a)}-${b.capitulo}`;
    if (a.versiculo && b.versiculo && a.capitulo === b.capitulo) return `${enTexto(a)}-${b.versiculo}`;
    return `${enTexto(a)}-${b.capitulo}${b.versiculo ? `:${b.versiculo}` : ''}`;
}

/** La cita corta del catálogo con la referencia puesta: «WCF 1.1», «Belgic Confession, Art. 4». */
export function citaDeSeccion(entrada: CatalogEntry, seccion: Pick<SeedSection, 'sectionReference'>): string {
    const ref = seccion.sectionReference;
    // «Art. Part I Summary» no: el «Art.» solo va delante de un número.
    const plantilla = /^\d/.test(ref) ? entrada.citation.short : entrada.citation.short.replace(/Art\. (?=\{section_reference\})/, '');
    return plantilla.replace('{section_reference}', ref);
}

/**
 * Un texto tomado de Project Gutenberg se distribuye sin su nombre ni su marca:
 * sus términos (§1.E) exigen la licencia completa a quien copie el texto con el
 * nombre. Es lo mismo que hace la semilla (ver data/FUENTES.md).
 */
export function esDeGutenberg(entrada: CatalogEntry): boolean {
    return /gutenberg/i.test(`${entrada.sourceUrl} ${(entrada.requiredAttribution ?? []).join(' ')}`);
}

function cuerpoDeSeccion(seccion: SeedSection): string {
    const partes: string[] = [];
    if (seccion.title) partes.push(`${seccion.title.replace(/\.$/, '')}.`);
    if (seccion.question && seccion.answer) partes.push(`Q. ${seccion.question}\nA. ${seccion.answer}`);
    else partes.push(seccion.text);
    if (seccion.proofTexts?.length) partes.push(`Proof texts: ${seccion.proofTexts.map(textoDePrueba).join('; ')}.`);
    return partes.join('\n\n');
}

/** La cabecera: qué texto es, de dónde sale y con qué licencia (Apache-2.0 pide conservar el aviso). */
function cabecera(entrada: CatalogEntry, semilla: SeedSectionFile): string {
    if (esDeGutenberg(entrada)) {
        return [`# ${entrada.title}`, '', `${entrada.title}, ${entrada.year}. English translation in the public domain.`].join('\n');
    }
    const lineas = [
        `# ${entrada.title}`,
        '',
        `${semilla.edition}.`,
        // La atribución que la edición ya nombra no se repite.
        ...(entrada.requiredAttribution ?? [])
            .filter((a) => !semilla.edition.includes((a.split(':')[1] ?? a).trim().split(' (')[0]!))
            .map((a) => `${a}.`),
        `Source: ${entrada.sourceUrl}`,
    ];
    if (entrada.requiredAttribution?.some((a) => a.includes('Apache-2.0'))) {
        lineas.push('The historical text is in the public domain. The transcription is licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0); it was converted to this format (note markers removed, proof texts written out).');
    }
    return lineas.join('\n');
}

export function markdownDeConfesion(entrada: CatalogEntry, semilla: SeedSectionFile): string {
    const secciones = [...semilla.sections].sort((a, b) => a.order - b.order);
    return [
        cabecera(entrada, semilla),
        ...secciones.map((s) => `## ${citaDeSeccion(entrada, s)}\n\n${cuerpoDeSeccion(s)}`),
    ].join('\n\n') + '\n';
}

export interface FichaDeLibro {
    id: string;
    title: string;
    shortTitle: string;
    author: string;
    year: number | string;
    type: 'theology';
    scope: 'whole-bible';
    coversBibleBooks: string[];
    language: string;
    license: string;
    licenseUrl: string | null;
    rightsStatus: string;
    ingestionStatus: string;
    riskLevel: string;
    sourceUrl: string;
    citation: CatalogEntry['citation'];
    coreStores: string[];
    /** Cuántos `## ` tiene que traer el markdown: la ingesta lo compara exacto. */
    expectedSections: number;
}

export function fichaDeConfesion(entrada: CatalogEntry, semilla: SeedSectionFile): FichaDeLibro {
    const autor = AUTORES[entrada.id as keyof typeof AUTORES];
    if (!autor) throw new Error(`Sin autor para ${entrada.id}`);
    return {
        id: idDelLibro(entrada.id),
        title: entrada.title,
        shortTitle: entrada.shortTitle,
        author: autor,
        year: entrada.year,
        type: 'theology',
        scope: 'whole-bible',
        coversBibleBooks: [],
        language: entrada.language,
        license: entrada.license,
        licenseUrl: entrada.licenseUrl ?? null,
        rightsStatus: esDeGutenberg(entrada)
            ? entrada.rightsStatus
            : [entrada.rightsStatus, ...(entrada.requiredAttribution ?? [])].join(' '),
        ingestionStatus: entrada.ingestionStatus,
        riskLevel: entrada.riskLevel,
        sourceUrl: entrada.sourceUrl,
        citation: entrada.citation,
        coreStores: [],
        expectedSections: semilla.sections.length,
    };
}

export function libroDeConfesion(confessionId: string): { ficha: FichaDeLibro; markdown: string } {
    const entrada = CONFESSION_CATALOG.find((c) => c.id === confessionId);
    const semilla = loadLocalSeed(confessionId);
    if (!entrada || !semilla) throw new Error(`Falta catálogo o semilla para ${confessionId}`);
    if (entrada.license !== 'Public Domain' || entrada.ingestionStatus !== 'approved_full_ingestion') {
        throw new Error(`${confessionId} no es apta para ingesta completa (${entrada.license}, ${entrada.ingestionStatus})`);
    }
    return { ficha: fichaDeConfesion(entrada, semilla), markdown: markdownDeConfesion(entrada, semilla) };
}

function main() {
    const salida = process.argv[2];
    if (!salida) throw new Error('Uso: npx tsx scripts/confesiones/librosDeConfesiones.ts <carpeta-de-salida>');
    mkdirSync(salida, { recursive: true });
    for (const id of CONFESIONES_DE_LA_BIBLIOTECA) {
        const { ficha, markdown } = libroDeConfesion(id);
        writeFileSync(join(salida, `${ficha.id}.json`), `${JSON.stringify(ficha, null, 2)}\n`);
        writeFileSync(join(salida, `${ficha.id}.md`), markdown);
        console.log(`${ficha.id}: ${ficha.expectedSections} secciones, ${(markdown.length / 1024).toFixed(0)} KB`);
    }
}

if (require.main === module) main();
