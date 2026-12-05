/**
 * Convierte las confesiones de dominio público a los archivos de secciones que
 * carga `ingestCoreLibraryConfessions` (`src/admin/confessions/data/*.json`).
 * Plan: docs/FASE_CONFESIONES_PD_2026-12.md (aprobado 2026-12-05).
 *
 * Fuentes, fijadas para que el resultado se pueda reproducir:
 *   - reformed-standards/compendium @ COMPENDIUM_SHA (Apache-2.0): Westminster
 *     (Confesión 1647 y Catecismos), 1689, Keach, Savoy, 39 Artículos, Belga,
 *     Heidelberg (traducción antigua de dominio público), Dort, la Confesión
 *     Escocesa (1560) y el Abstract of Principles (1858).
 *   - El texto americano de Westminster (Confesión y Catecismo Mayor): el de
 *     1647 con los cambios de `revisionAmericana.ts`.
 *   - Project Gutenberg #275 (dominio público): la Confesión de Augsburgo.
 *
 *   npx tsx scripts/confesiones/convertirConfesiones.ts
 *
 * Cada sección: referencia (1.1, Q21, 2.R3), título (capítulo o día del
 * Señor), texto limpio (sin las marcas de nota [a] ni el markdown) y los
 * textos de prueba bíblicos de la fuente, en OSIS (`Rom.14.7`).
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { catecismoMayorAmericano, confesionAmericana } from './revisionAmericana';
// js-yaml llega por dependencias del monorepo; solo lo usa este script.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const yaml = require('js-yaml') as { load: (s: string) => unknown };

export const COMPENDIUM_SHA = 'c2f698ed3dea';
const RAW = (ruta: string) => `https://raw.githubusercontent.com/reformed-standards/compendium/${COMPENDIUM_SHA}/data/${ruta}`;
const GUTENBERG_AUGSBURGO = 'https://www.gutenberg.org/cache/epub/275/pg275.txt';
const DESTINO = join(__dirname, '../../src/admin/confessions/data');

/** La edición del texto americano: qué es y de dónde salen los cambios. */
const EDICION_AMERICANA_WCF = 'Westminster Confession of Faith, American text: the 1647 text with the American amendments of 1788 as in the Philadelphia printing of 1789 (new proof texts from Schaff, The Creeds of Christendom, vol. 3, 1877), the verbal variants of that printing that the OPC keeps today, and the later omissions in 22.3, 24.4 and 25.6, as confessed by the OPC';
const EDICION_AMERICANA_WLC = 'Westminster Larger Catechism, American text: the 1647 text with the American amendment of 1788 (Q. 109) and the verbal variants of the Philadelphia printing of 1789 that the OPC keeps today';

type Versos = string[] | Record<string, string[]> | undefined;
interface Seccion { sectionReference: string; title?: string; text: string; question?: string; answer?: string; proofTexts?: string[]; note?: string; order: number }

/** La nota de la edición, si la hay (solo el texto americano de Westminster). */
const conNota = (nota: unknown) => (typeof nota === 'string' && nota.trim() ? { note: nota.trim() } : {});

/** Sin marcas de nota ([a], [12]), sin markdown simple y con los espacios normalizados. */
export function limpiar(texto: string): string {
    return String(texto ?? '')
        .replace(/\[(?:[a-z]{1,2}|\d{1,3})\]/g, '')
        // Cortes de línea de la transcripción («command- ments»): un guion con
        // espacio dentro de una palabra nunca es legítimo.
        .replace(/([a-z])- ([a-z])/g, '$1$2')
        .replace(/\*\*?([^*]+)\*\*?/g, '$1')
        .replace(/(^|\s)_([^_]+)_(?=\s|[.,;:]|$)/g, '$1$2')
        .replace(/\s+/g, ' ')
        .replace(/\s+([.,;:])/g, '$1')
        .trim();
}

/** Los textos de prueba, en el orden de la fuente y sin repetir. */
export function textosDePrueba(v: Versos): string[] | undefined {
    if (!v) return undefined;
    const todos = Array.isArray(v) ? v : Object.values(v).flat();
    // La fuente trae algún `null` suelto (Keach P. 104): no es un texto de prueba.
    // La Escocesa trae «John.14.-John.16»: el punto suelto antes del guion sobra.
    const unicos = [...new Set(todos.filter((x) => x !== null && x !== undefined && String(x).trim() !== '').map((x) => String(x).trim().replace(/\.(?=-|$)/g, '')))];
    return unicos.length ? unicos : undefined;
}

type Doc = Record<string, any>;

export function deConfesion(doc: Doc): Seccion[] {
    const out: Seccion[] = [];
    for (const ch of doc.chapters ?? []) {
        if (Array.isArray(ch.articles)) {
            for (const a of ch.articles) out.push({ sectionReference: `${ch.number}.${a.number}`, title: limpiar(ch.name), text: limpiar(a.text), proofTexts: textosDePrueba(a.verses), ...conNota(a.note), order: 0 });
        } else {
            out.push({ sectionReference: String(ch.number), title: limpiar(ch.name), text: limpiar(ch.text), proofTexts: textosDePrueba(ch.verses), order: 0 });
        }
        for (const r of ch.rejections ?? []) {
            out.push({ sectionReference: `${ch.number}.R${r.number}`, title: `${limpiar(ch.name)} — Rejection of Errors`, text: limpiar(r.text), proofTexts: textosDePrueba(r.verses), order: 0 });
        }
    }
    if (typeof doc.conclusion === 'string' && doc.conclusion.trim()) out.push({ sectionReference: 'Conclusion', title: 'Conclusion', text: limpiar(doc.conclusion), order: 0 });
    return out.map((s, i) => ({ ...s, order: i + 1 }));
}

/**
 * En la fuente, Keach P. 105 y P. 109 quedaron anidadas (sangría errada)
 * dentro de los textos de prueba de la 104 y la 108: se rescatan como
 * preguntas propias y se ordena por número.
 */
function rescatarAnidadas(qs: Doc[]): Doc[] {
    const out: Doc[] = [];
    for (const q of qs) {
        const versos = Array.isArray(q.verses) ? q.verses : null;
        const anidadas = versos ? versos.filter((v: unknown) => v && typeof v === 'object' && 'question' in (v as Doc)) : [];
        out.push(anidadas.length ? { ...q, verses: versos!.filter((v: unknown) => !anidadas.includes(v)) } : q);
        out.push(...rescatarAnidadas(anidadas as Doc[]));
    }
    return out.sort((a, b) => Number(a.number) - Number(b.number));
}

export function deCatecismo(doc: Doc): Seccion[] {
    const preguntas: Array<{ q: Doc; dia?: number }> = doc.days
        ? doc.days.flatMap((d: Doc) => rescatarAnidadas(d.questions).map((q: Doc) => ({ q, dia: d.number })))
        : rescatarAnidadas(doc.questions).map((q: Doc) => ({ q }));
    return preguntas.map(({ q, dia }, i) => {
        const question = limpiar(q.question);
        const answer = limpiar(q.answer);
        return { sectionReference: `Q${q.number}`, ...(dia ? { title: `Lord's Day ${dia}` } : {}), text: `${question} ${answer}`, question, answer, proofTexts: textosDePrueba(q.verses), ...conNota(q.note), order: i + 1 };
    });
}

/**
 * Augsburgo (Gutenberg #275): 28 artículos «Article I: Of God.». El resumen de
 * la primera parte (tras el art. 21), la introducción a los abusos y la
 * conclusión van como secciones propias; las firmas quedan fuera.
 */
export function deAugsburgo(txt: string): Seccion[] {
    const cuerpo = txt.split('*** END OF THE PROJECT GUTENBERG EBOOK')[0]!.split(/^Your Imperial Majesty's faithful subjects:/m)[0]!;
    const partes = cuerpo.split(/^Article ([IVXL]+): (.+)$/m);
    const romano = (r: string) => r.split('').reduce((acc, c, i, a) => {
        const v = ({ I: 1, V: 5, X: 10, L: 50 } as Record<string, number>)[c]!;
        const sig = ({ I: 1, V: 5, X: 10, L: 50 } as Record<string, number>)[a[i + 1] ?? ''] ?? 0;
        return acc + (v < sig ? -v : v);
    }, 0);
    const out: Seccion[] = [];
    for (let i = 1; i < partes.length; i += 3) {
        let texto = partes[i + 2]!;
        const numero = romano(partes[i]!);
        let extra: Seccion[] = [];
        const [antesConclusion, conclusion] = texto.split(/^CONCLUSION\.$/m);
        if (conclusion) { texto = antesConclusion!; extra.push({ sectionReference: 'Conclusion', title: 'Conclusion', text: limpiar(conclusion), order: 0 }); }
        const [antesAbusos, abusos] = texto.split(/^ARTICLES IN WHICH ARE REVIEWED THE ABUSES WHICH HAVE BEEN CORRECTED\.$/m);
        if (abusos) { texto = antesAbusos!; extra = [{ sectionReference: 'Part II', title: 'Articles in which are reviewed the abuses which have been corrected', text: limpiar(abusos), order: 0 }, ...extra]; }
        const [articulo, resumen] = texto.split(/^(?=This is about the Sum of our Doctrine)/m);
        if (resumen) { texto = articulo!; extra = [{ sectionReference: 'Part I Summary', title: 'Summary of the doctrine', text: limpiar(resumen), order: 0 }, ...extra]; }
        out.push({ sectionReference: String(numero), title: limpiar(partes[i + 1]!), text: limpiar(texto), order: 0 }, ...extra);
    }
    return out.map((s, i) => ({ ...s, order: i + 1 }));
}

const COMPENDIUM: Array<{ id: string; ruta: string; tipo: 'confesion' | 'catecismo'; edicion: string; revision?: (doc: Doc) => Doc }> = [
    { id: 'westminster-confession', ruta: 'westminster/wcf.yaml', tipo: 'confesion', edicion: 'Westminster Confession of Faith, 1647 text' },
    { id: 'westminster-shorter-catechism', ruta: 'westminster/wsc.yaml', tipo: 'catecismo', edicion: 'Westminster Shorter Catechism, 1647' },
    { id: 'westminster-larger-catechism', ruta: 'westminster/wlc.yaml', tipo: 'catecismo', edicion: 'Westminster Larger Catechism, 1647' },
    { id: 'london-baptist-confession-1689', ruta: 'second-london/1689-confession.yaml', tipo: 'confesion', edicion: 'Second London Baptist Confession of Faith, 1689' },
    { id: 'baptist-catechism-1693', ruta: 'second-london/keach.yaml', tipo: 'catecismo', edicion: "Baptist Catechism (Keach's Catechism)" },
    { id: 'savoy-declaration', ruta: 'british/savoy.yaml', tipo: 'confesion', edicion: 'Savoy Declaration of Faith and Order, 1658' },
    { id: 'thirty-nine-articles', ruta: 'anglican/39-articles.yaml', tipo: 'confesion', edicion: 'Thirty-Nine Articles of Religion, 1571' },
    { id: 'belgic-confession', ruta: 'three-forms-of-unity/belgic-confession.yaml', tipo: 'confesion', edicion: 'Belgic Confession, 1561 (older public-domain English translation)' },
    { id: 'heidelberg-catechism', ruta: 'three-forms-of-unity/heidelberg-catechism.yaml', tipo: 'catecismo', edicion: 'Heidelberg Catechism, 1563 (older public-domain English translation)' },
    { id: 'canons-of-dort', ruta: 'three-forms-of-unity/canons-of-dort.yaml', tipo: 'confesion', edicion: 'Canons of Dort, 1619' },
    // Fase 5a: el texto americano (D7), desde la misma transcripción de 1647.
    { id: 'westminster-confession-american', ruta: 'westminster/wcf.yaml', tipo: 'confesion', edicion: EDICION_AMERICANA_WCF, revision: confesionAmericana },
    { id: 'westminster-larger-catechism-american', ruta: 'westminster/wlc.yaml', tipo: 'catecismo', edicion: EDICION_AMERICANA_WLC, revision: catecismoMayorAmericano },
    { id: 'scots-confession', ruta: 'scottish/scots-confession.yaml', tipo: 'confesion', edicion: 'The Scots Confession, 1560' },
    { id: 'abstract-of-principles-1858', ruta: 'second-london/1858-abstract-of-principles.yaml', tipo: 'confesion', edicion: 'Abstract of Principles, 1858' },
];

function escribir(id: string, edition: string, sections: Seccion[]) {
    const archivo = join(DESTINO, `${id}.json`);
    writeFileSync(archivo, `${JSON.stringify({ confessionId: id, language: 'en', edition, sections }, null, 2)}\n`);
    console.log(`${id}: ${sections.length} secciones → ${archivo}`);
}

async function main() {
    for (const c of COMPENDIUM) {
        const res = await fetch(RAW(c.ruta));
        if (!res.ok) throw new Error(`${c.ruta}: HTTP ${res.status}`);
        const leido = yaml.load(await res.text()) as Doc;
        const doc = c.revision ? c.revision(leido) : leido;
        const secciones = c.tipo === 'confesion' ? deConfesion(doc) : deCatecismo(doc);
        escribir(c.id, `${c.edicion} — transcription: reformed-standards/compendium @ ${COMPENDIUM_SHA} (Apache-2.0)`, secciones);
    }
    const aug = await fetch(GUTENBERG_AUGSBURGO);
    if (!aug.ok) throw new Error(`Augsburgo: HTTP ${aug.status}`);
    escribir('augsburg-confession', 'Augsburg Confession, 1530 (English translation, public domain) — text: Project Gutenberg eBook #275', deAugsburgo(await aug.text()));
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
