import { parseSermonDocument, runsText } from '../drafting/sermonDocument';

/**
 * La idea central con la que la revisión de posturas contrarias (ADR-033)
 * busca en la biblioteca antes de publicar.
 *
 * Por qué no basta el título: un sermón que no salió del asistente no guarda
 * la tesis del pastor (`pastoralSeed`), y la búsqueda caía al título
 * («Esdras 4:1-5…»). Con un título la búsqueda es pobre y el modal muestra
 * como «tu idea central» algo que no es una idea (fundador, 2026-11-29). La
 * mayoría de esos sermones sí la escriben: la «Proposición homilética» del
 * manuscrito.
 *
 * Orden: la tesis guardada → la proposición escrita en el sermón → el título
 * del borrador → el título.
 */
export interface SermonCentralIdeaSource {
    title: string;
    content?: string | undefined;
    wizardProgress?: {
        draft?: { title?: string | undefined; pastoralSeed?: { centralIdea?: string | undefined } | undefined } | undefined;
    } | undefined;
}

/** Tope de largo: la idea va a una búsqueda y a un modal, no un capítulo. */
export const SERMON_CENTRAL_IDEA_MAX_CHARS = 600;

/** «Proposición», «Proposición homilética», «Homiletical proposition» — nunca «exegética». */
const ROTULO = /^(?:proposici[oó]n(?:\s+homil[eé]tica)?|(?:homiletical\s+)?proposition)/i;
/** La numeración de un título: «III. », «2) ». */
const NUMERO = /^(?:[IVXLC]+|\d+)[.)]\s+/i;
/** El rótulo solo, como título de sección. */
const TITULO = new RegExp(`${ROTULO.source}\\s*[:.]?\\s*$`, 'i');
/** El rótulo con la proposición detrás: «**Proposición homilética:** En Esdras…». */
const EN_LINEA = new RegExp(`${ROTULO.source}(?:\\s*[:—–]|\\.\\s|\\s+-)\\s*(\\S[\\s\\S]*)$`, 'i');

const plano = (s: string) => s.replace(/\s+/g, ' ').trim();
const sinNumero = (s: string) => plano(s).replace(NUMERO, '');
/** La proposición escrita detrás del rótulo, o `null`. */
const detrasDelRotulo = (s: string) => sinNumero(s).match(EN_LINEA)?.[1]!.trim() || null;

/** La proposición homilética escrita en el manuscrito, o `null`. */
export function sermonPropositionFromContent(markdown: string | undefined): string | null {
    const bloques = parseSermonDocument(markdown ?? '');
    const delQueSigue = (i: number): string | null => {
        const sigue = bloques[i + 1];
        if (sigue?.kind === 'paragraph') return plano(runsText(sigue.runs)) || null;
        if (sigue?.kind === 'quote') return plano(sigue.paragraphs.map(runsText).join(' ')) || null;
        return null;
    };
    for (let i = 0; i < bloques.length; i++) {
        const b = bloques[i]!;
        if (b.kind === 'heading') {
            const texto = runsText(b.runs);
            // «### Proposición: X» lleva la proposición en el mismo título.
            const enElTitulo = detrasDelRotulo(texto);
            if (enElTitulo) return enElTitulo;
            if (TITULO.test(sinNumero(texto))) {
                const p = delQueSigue(i);
                if (p) return p;
            }
            continue;
        }
        if (b.kind === 'list' || b.kind === 'quote') {
            // «- **Proposición:** X», «> **Proposición:** X».
            for (const runs of b.kind === 'list' ? b.items : b.paragraphs) {
                const p = detrasDelRotulo(runsText(runs));
                if (p) return p;
            }
            continue;
        }
        // El rótulo en negrita como renglón propio, con la proposición abajo
        // (en el mismo párrafo o en el siguiente).
        const [primera, ...resto] = runsText(b.runs).split('\n');
        if (TITULO.test(plano(primera ?? ''))) {
            const p = plano(resto.join(' ')) || delQueSigue(i);
            if (p) return p;
            continue;
        }
        const p = detrasDelRotulo(runsText(b.runs));
        if (p) return p;
    }
    return null;
}

export function sermonCentralIdea(sermon: SermonCentralIdeaSource): string {
    const idea =
        sermon.wizardProgress?.draft?.pastoralSeed?.centralIdea?.trim() ||
        sermonPropositionFromContent(sermon.content) ||
        sermon.wizardProgress?.draft?.title?.trim() ||
        sermon.title.trim();
    return idea.length > SERMON_CENTRAL_IDEA_MAX_CHARS
        ? `${idea.slice(0, SERMON_CENTRAL_IDEA_MAX_CHARS).trimEnd()}…`
        : idea;
}
