/**
 * Westminster en español (fase 5b de docs/FASE_CONFESIONES_PD_2026-12.md):
 * la Confesión de fe (texto americano de 1788) y el Catecismo Menor de
 * *Doctrinas y reglamentos de la Iglesia Presbiteriana* (Monterey, 1880;
 * archive.org `doctrinasyreglam00west`, dominio público).
 *
 * Entrada: `data/es/thomson-1880-diplomatico.json`, lo impreso tal cual
 * (dos lecturas independientes del escaneo, cotejadas palabra por palabra;
 * cada desacuerdo se decidió mirando la imagen ampliada).
 * Salida: `data/es/<id>.json`, el texto de cada sección en ortografía actual
 * (`ortografiaActual.ts`), sin las llamadas a los textos de prueba, y con lo
 * que quitaron las revisiones americanas posteriores (1887, 1903), igual que
 * el texto inglés de `revisionAmericana.ts`.
 *
 *   npx tsx scripts/confesiones/thomson1880.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { aplicarErratas, ortografiaActual } from './ortografiaActual';

const DATOS = join(__dirname, '../../src/admin/confessions/data/es');

export interface SeccionDiplomatica {
    ref: string;
    titulo?: string;
    texto?: string;
    pregunta?: string;
    respuesta?: string;
    paginasPdf: number[];
}

export interface SeccionEspanol {
    sectionReference: string;
    title?: string;
    text: string;
    question?: string;
    answer?: string;
    note?: string;
    order: number;
}

export const EDICION_CONFESION =
    'Confesión de fe de Westminster, texto americano de 1788, traducida del inglés por H. C. Thomson, en Doctrinas y reglamentos de la Iglesia Presbiteriana (Monterey: Tipografía del Comercio, 1880), dominio público; ortografía actualizada y erratas de imprenta corregidas por Preach. Como en el texto inglés, se quita lo que suprimieron las revisiones de 1887 (24.4) y 1903 (22.3, 25.6)';
export const EDICION_CATECISMO =
    'Catecismo Menor de Westminster, en Doctrinas y reglamentos de la Iglesia Presbiteriana (Monterey: Tipografía del Comercio, 1880), dominio público; ortografía actualizada y erratas de imprenta corregidas por Preach';

/** Lo que quitaron las revisiones posteriores a 1788; tiene que estar una sola vez. */
export const SUPRESIONES: ReadonlyArray<{ ref: string; de: string; a: string; nota: string }> = [
    {
        ref: '22.3',
        de: ' Sin embargo, es un pecado rehusarse de hacer un juramento tocante a una cosa que es buena y justa, si la autoridad legal se lo exige.',
        a: '',
        nota: 'Revisión americana de 1903: se omite la última frase («Sin embargo, es un pecado rehusarse de hacer un juramento…»).',
    },
    {
        ref: '24.4',
        de: ' Los grados de consanguinidad o parentesco prohibidos al hombre, muerto este lo son también para su viuda, e igual caso sucede respecto a la mujer.',
        a: '',
        nota: 'Revisión americana de 1887: se omite la última frase (los grados de parentesco prohibidos al viudo y a la viuda).',
    },
    {
        ref: '25.6',
        de: 'en ningún sentido; pues es aquel anticristo, aquel inicuo, e hijo de perdición, que se ensalza en la iglesia contra Cristo, y contra todo lo que se llama Dios.',
        a: 'en ningún sentido.',
        nota: 'Revisión americana de 1903: se omite «pues es aquel anticristo, aquel inicuo, e hijo de perdición…».',
    },
];

/**
 * Quita las llamadas a los textos de prueba: «(1)», «[2]», «(3.)», «(I4)», «(*)».
 * La puntuación que el cajista metió dentro de la llamada («palabra (1:) ni»)
 * se conserva si el texto no traía ya puntuación antes.
 */
export function sinLlamadas(t: string): string {
    return t
        .replace(/(\S?)\s*[([]\s*(?:\d{1,2}|I\d?|\*)\s*([.,;:]?)\s*[)\]]/g, (_m, antes: string, signo: string) =>
            /[.,;:!?]/.test(antes) || !signo ? antes : `${antes}${signo}`)
        .replace(/\s+([.,;:!?])/g, '$1')
        // «humillarlos; (1);» deja «;;»: de varios signos seguidos queda el más fuerte.
        .replace(/[.,;:](?:\s*[.,;:])+/g, (m) => ['.', ';', ':', ','].find((c) => m.includes(c))!)
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/ *\n */g, '\n')
        .trim();
}

/** «Jesu-Cristo» → «Jesucristo», «anti-cristo» → «anticristo» (guion del cajista). */
export const sinGuiones = (t: string) => t.replace(/\bJesu\s*[-–]*\s*Cristo\b/g, 'Jesucristo').replace(/\banti\s*[-–]*\s*cristo\b/g, 'anticristo');

/**
 * Coma con la cola gastada: en el escaneo se ve punto, pero la frase sigue en
 * minúscula («criatura. de modo que»). Es coma. La lista de libros de 1.2 va
 * separada por puntos y no se toca.
 */
export const comaGastada = (ref: string, t: string) => (ref === '1.2' ? t : t.replace(/\. (?=[a-záéíóúñ])/g, ', '));

export function actual(ref: string, texto: string): string {
    return ortografiaActual(ref, comaGastada(ref, sinGuiones(sinLlamadas(aplicarErratas(ref, texto)))));
}

function suprimir(ref: string, texto: string): { text: string; note?: string } {
    const s = SUPRESIONES.find((x) => x.ref === ref);
    if (!s) return { text: texto };
    const veces = texto.split(s.de).length - 1;
    if (veces !== 1) throw new Error(`Supresión ${ref}: el texto aparece ${veces} veces`);
    return { text: texto.replace(s.de, s.a), note: s.nota };
}

export function confesion(secciones: readonly SeccionDiplomatica[]): SeccionEspanol[] {
    return secciones.map((s, i) => {
        if (!s.texto) throw new Error(`${s.ref} sin texto`);
        const { text, note } = suprimir(s.ref, actual(s.ref, s.texto));
        return {
            sectionReference: s.ref,
            ...(s.titulo ? { title: ortografiaActual(s.ref, s.titulo, { titulo: true }).replace(/\.$/, '') } : {}),
            text,
            ...(note ? { note } : {}),
            order: i + 1,
        };
    });
}

export function catecismo(secciones: readonly SeccionDiplomatica[]): SeccionEspanol[] {
    return secciones.map((s, i) => {
        if (!s.pregunta || !s.respuesta) throw new Error(`${s.ref} sin pregunta o respuesta`);
        // Juntas: una errata está en la pregunta o en la respuesta, y se busca una sola vez.
        const partes = actual(s.ref, `${s.pregunta} || ${s.respuesta}`).split(' || ');
        if (partes.length !== 2) throw new Error(`${s.ref}: no se separan pregunta y respuesta`);
        const [question, answer] = partes as [string, string];
        return { sectionReference: s.ref, text: `${question} ${answer}`, question, answer, order: i + 1 };
    });
}

/** El título de un capítulo vale para todas sus secciones, como en el inglés. */
export function titulosPorCapitulo(secciones: SeccionEspanol[]): SeccionEspanol[] {
    let titulo: string | undefined;
    return secciones.map((s) => {
        const [cap, art] = s.sectionReference.split('.');
        if (s.title) titulo = s.title;
        else if (art === '1') throw new Error(`${s.sectionReference}: el capítulo ${cap} no trae título`);
        return { ...s, title: titulo! };
    });
}

function main() {
    const fuente = JSON.parse(readFileSync(join(DATOS, 'thomson-1880-diplomatico.json'), 'utf8')) as {
        confesion: SeccionDiplomatica[];
        catecismo: SeccionDiplomatica[];
    };
    const salidas = [
        { confessionId: 'westminster-confession-american', edition: EDICION_CONFESION, sections: titulosPorCapitulo(confesion(fuente.confesion)) },
        { confessionId: 'westminster-shorter-catechism', edition: EDICION_CATECISMO, sections: catecismo(fuente.catecismo) },
    ];
    for (const s of salidas) {
        writeFileSync(join(DATOS, `${s.confessionId}.json`), `${JSON.stringify({ ...s, language: 'es' }, null, 2)}\n`);
        console.log(`${s.confessionId}: ${s.sections.length} secciones en español`);
    }
}

if (require.main === module) main();
