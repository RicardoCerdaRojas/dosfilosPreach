/**
 * Las confesiones de dominio público como libros de la biblioteca de la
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
import { loadLocalSeed, spanishEdition, type SeedSection, type SeedSectionFile } from '../../src/admin/confessions/loader';
import {
    CONFESIONES_DE_LA_BIBLIOTECA,
    citaDeSeccion,
    idDelLibro,
    type ConfesionDeLaBiblioteca,
} from '../../src/admin/confessions/librosDeLaPlataforma';

export { CONFESIONES_DE_LA_BIBLIOTECA, idDelLibro };


/**
 * El autor, en la forma que da una buena clave de cita: la cita se arma con el
 * apellido (`apellidoDelAutor`: lo de antes de la coma, o la última palabra),
 * así «(Westminster, WCF 1.1)» y no «(Assembly, …)».
 */
export const AUTORES: Readonly<Record<ConfesionDeLaBiblioteca, string>> = {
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
    'westminster-confession-american': 'Assembly of Divines at Westminster',
    'westminster-larger-catechism-american': 'Assembly of Divines at Westminster',
    'scots-confession': 'Knox, John; Winram, John; Spottiswoode, John; Willock, John; Douglas, John; Row, John',
    'abstract-of-principles-1858': 'Manly, Basil, Jr.',
};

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

/** Nombre español de cada libro OSIS, como lo escriben las Biblias actuales (y lo lee `refsDeTexto`). */
export const NOMBRE_ESPANOL: Readonly<Record<string, string>> = {
    Gen: 'Génesis', Exod: 'Éxodo', Lev: 'Levítico', Num: 'Números', Deut: 'Deuteronomio',
    Josh: 'Josué', Judg: 'Jueces', Ruth: 'Rut', '1Sam': '1 Samuel', '2Sam': '2 Samuel',
    '1Kgs': '1 Reyes', '2Kgs': '2 Reyes', '1Chr': '1 Crónicas', '2Chr': '2 Crónicas',
    Ezra: 'Esdras', Neh: 'Nehemías', Esth: 'Ester', Job: 'Job', Ps: 'Salmos', Prov: 'Proverbios',
    Eccl: 'Eclesiastés', Song: 'Cantares', Isa: 'Isaías', Jer: 'Jeremías',
    Lam: 'Lamentaciones', Ezek: 'Ezequiel', Dan: 'Daniel', Hos: 'Oseas', Joel: 'Joel',
    Amos: 'Amós', Obad: 'Abdías', Jonah: 'Jonás', Mic: 'Miqueas', Nah: 'Nahúm',
    Hab: 'Habacuc', Zeph: 'Sofonías', Hag: 'Hageo', Zech: 'Zacarías', Mal: 'Malaquías',
    Matt: 'Mateo', Mark: 'Marcos', Luke: 'Lucas', John: 'Juan', Acts: 'Hechos', Rom: 'Romanos',
    '1Cor': '1 Corintios', '2Cor': '2 Corintios', Gal: 'Gálatas', Eph: 'Efesios',
    Phil: 'Filipenses', Col: 'Colosenses', '1Thess': '1 Tesalonicenses',
    '2Thess': '2 Tesalonicenses', '1Tim': '1 Timoteo', '2Tim': '2 Timoteo', Titus: 'Tito',
    Phlm: 'Filemón', Heb: 'Hebreos', Jas: 'Santiago', '1Pet': '1 Pedro', '2Pet': '2 Pedro',
    '1John': '1 Juan', '2John': '2 Juan', '3John': '3 Juan', Jude: 'Judas', Rev: 'Apocalipsis',
};

type Nombres = Readonly<Record<string, string>>;
const enTexto = (p: Punto, nombres: Nombres = NOMBRE_INGLES) => `${nombres[p.libro]} ${p.capitulo}${p.versiculo ? `:${p.versiculo}` : ''}`;

/**
 * «Rom.1.19-Rom.1.20» → «Romans 1:19-20»; «Ps.19.1-Ps.20.3» → «Psalm 19:1-20:3»;
 * «Isa.53» → «Isaiah 53». Una referencia que no se entiende sale tal cual: se
 * lee igual, y la prueba de las claves la delata.
 */
export function textoDePrueba(osis: string, nombres: Nombres = NOMBRE_INGLES): string {
    const [ini, fin, ...resto] = osis.split('-');
    const a = ini ? punto(ini) : null;
    if (!a || resto.length) return osis;
    if (fin === undefined) return enTexto(a, nombres);
    const b = punto(fin);
    if (!b) return osis;
    if (b.libro !== a.libro) return `${enTexto(a, nombres)} - ${enTexto(b, nombres)}`;
    if (!a.versiculo && !b.versiculo) return `${enTexto(a, nombres)}-${b.capitulo}`;
    if (a.versiculo && b.versiculo && a.capitulo === b.capitulo) return `${enTexto(a, nombres)}-${b.versiculo}`;
    return `${enTexto(a, nombres)}-${b.capitulo}${b.versiculo ? `:${b.versiculo}` : ''}`;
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
    if (seccion.proofTexts?.length) partes.push(`Proof texts: ${seccion.proofTexts.map((o) => textoDePrueba(o)).join('; ')}.`);
    if (seccion.note) partes.push(`Note: ${seccion.note}`);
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
        ...secciones.map((s) => `## ${citaDeSeccion(entrada, s.sectionReference)}\n\n${cuerpoDeSeccion(s)}`),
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

/**
 * Los libros en español (fase 5b): mismo texto de la confesión, traducción de
 * dominio público. No son confesiones aparte del catálogo: salen de la sección
 * `es` de la semilla inglesa, con los textos de prueba de esa semilla.
 */
export const LIBROS_EN_ESPANOL = [
    {
        confessionId: 'westminster-confession-american',
        id: 'pd-westminster-confession-es',
        title: 'Confesión de fe de Westminster (Monterey, 1880)',
        shortTitle: 'CFW',
        cita: (ref: string) => `CFW ${ref}`,
    },
    {
        confessionId: 'westminster-shorter-catechism',
        id: 'pd-westminster-shorter-catechism-es',
        title: 'Catecismo Menor de Westminster (Monterey, 1880)',
        shortTitle: 'CMW',
        cita: (ref: string) => `CMW ${ref.replace(/^Q/, 'P. ')}`,
    },
] as const;

const FUENTE_1880 = 'https://archive.org/details/doctrinasyreglam00west';

function cuerpoEnEspanol(seccion: SeedSection): string {
    const es = seccion.es!;
    const partes: string[] = [];
    if (es.title) partes.push(`${es.title.replace(/\.$/, '')}.`);
    if (es.question && es.answer) partes.push(`P. ${es.question}\nR. ${es.answer}`);
    else partes.push(es.text);
    if (seccion.proofTexts?.length) partes.push(`Textos de prueba: ${seccion.proofTexts.map((o) => textoDePrueba(o, NOMBRE_ESPANOL)).join('; ')}.`);
    if (es.note) partes.push(`Nota: ${es.note}`);
    return partes.join('\n\n');
}

export function libroEnEspanol(libroId: (typeof LIBROS_EN_ESPANOL)[number]['id']): { ficha: FichaDeLibro; markdown: string } {
    const libro = LIBROS_EN_ESPANOL.find((l) => l.id === libroId)!;
    const semilla = loadLocalSeed(libro.confessionId);
    const edicion = spanishEdition(libro.confessionId);
    if (!semilla || !edicion || semilla.sections.some((s) => !s.es)) throw new Error(`${libro.confessionId} sin texto en español`);
    const secciones = [...semilla.sections].sort((a, b) => a.order - b.order);
    const markdown = [
        [`# ${libro.title}`, '', `${edicion}.`, 'Los textos de prueba son los de la edición inglesa del mismo texto.', `Fuente: ${FUENTE_1880}`].join('\n'),
        ...secciones.map((s) => `## ${libro.cita(s.sectionReference)}\n\n${cuerpoEnEspanol(s)}`),
    ].join('\n\n') + '\n';
    const ficha: FichaDeLibro = {
        id: libro.id,
        title: libro.title,
        shortTitle: libro.shortTitle,
        author: 'Asamblea de Westminster',
        year: 1880,
        type: 'theology',
        scope: 'whole-bible',
        coversBibleBooks: [],
        language: 'Spanish',
        license: 'Public Domain',
        licenseUrl: null,
        rightsStatus: `Dominio público (impreso en 1880). ${edicion}.`,
        ingestionStatus: 'approved_full_ingestion',
        riskLevel: 'low',
        sourceUrl: FUENTE_1880,
        citation: {
            short: `${libro.shortTitle} {section_reference}`,
            footnote: `${libro.title.replace(/ \(.*\)$/, '')}, {section_reference}.`,
            bibliography: `${libro.title.replace(/ \(.*\)$/, '')}. En Doctrinas y reglamentos de la Iglesia Presbiteriana. Monterey: Tipografía del Comercio, 1880.`,
            ragDisplay: `Fuente: ${libro.title.replace(/ \(.*\)$/, '')}, {section_reference}.`,
        },
        coreStores: [],
        expectedSections: secciones.length,
    };
    return { ficha, markdown };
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
    for (const { id } of LIBROS_EN_ESPANOL) {
        const { ficha, markdown } = libroEnEspanol(id);
        writeFileSync(join(salida, `${ficha.id}.json`), `${JSON.stringify(ficha, null, 2)}\n`);
        writeFileSync(join(salida, `${ficha.id}.md`), markdown);
        console.log(`${ficha.id}: ${ficha.expectedSections} secciones, ${(markdown.length / 1024).toFixed(0)} KB`);
    }
}

if (require.main === module) main();
