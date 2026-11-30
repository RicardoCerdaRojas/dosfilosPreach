import { findBibleReferences } from '../bible/referenceSpans';
import { resolveBibleBook } from '../bible/bibleBookTable';
import { parseSermonDocument, runsText } from '../drafting/sermonDocument';
import { classifySermonQuote } from '../drafting/sermonQuotes';

/**
 * El pasaje que se le PROPONE a un sermón que no lo tiene (fase 4, pedido del
 * fundador: muchos sermones publicados tienen el pasaje en el título o en el
 * texto y no en su campo, y la lista dice «Falta: pasaje»). Solo propone:
 * el pastor lo confirma con un toque; nunca se guarda solo.
 *
 * Dónde mira, en orden de confianza:
 *  1. el título («El Dios que persigue al rebelde: Jonás 1:1-3»);
 *  2. el pasaje de una cita (`> **Jonás 1:1-3** — texto`), que es como el
 *     asistente escribe la lectura de cada punto: el primero;
 *  3. un encabezado de lectura («Lectura del pasaje: Juan 14:1-14»).
 * No toma la primera referencia cualquiera del texto: suele ser una cita
 * cruzada de la introducción, no el pasaje del sermón.
 */
export function suggestSermonPassage(sermon: { title: string; content: string }): string | null {
    const delTitulo = findBibleReferences(sermon.title)[0];
    if (delTitulo) return tidyReference(delTitulo.reference);

    for (const b of parseSermonDocument(sermon.content ?? '')) {
        if (b.kind === 'quote') {
            const cabeza = b.paragraphs[0]?.[0];
            const tipo = classifySermonQuote({ leadingBold: cabeza?.bold ? cabeza.text : null, paragraphs: b.paragraphs.map(runsText) });
            if (tipo === 'passage' && cabeza) return tidyReference(cabeza.text);
        }
        if (b.kind === 'heading') {
            const texto = runsText(b.runs);
            if (/^(lectura|texto|pasaje)/i.test(texto.trim())) {
                const ref = findBibleReferences(texto)[0];
                if (ref) return tidyReference(ref.reference);
            }
        }
    }
    return null;
}

/**
 * «jonas 1:1-3» → «Jonás 1:1-3»: el libro con su nombre si es un nombre
 * completo conocido; una abreviatura («Stg 3:1») queda como está, con
 * mayúscula. Espacios de más fuera.
 */
export function tidyReference(ref: string): string {
    const limpio = ref.trim().replace(/\s+/g, ' ');
    const m = limpio.match(/^((?:[1-3]\s?)?[^\d\s][^\d]*?)\s*(\d.*)$/);
    if (!m) return limpio;
    const libro = m[1]!.trim();
    const resto = m[2]!;
    const conocido = resolveBibleBook(libro);
    const nombre = conocido ? conocido.key : libro.replace(/(^|\s)(\p{L})/u, (_, sp: string, l: string) => sp + l.toUpperCase());
    return `${nombre} ${resto}`;
}
