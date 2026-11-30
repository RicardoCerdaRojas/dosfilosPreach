import type { Sermon } from '../entities/Sermon';

/**
 * ¿El asistente pisaría texto que el pastor corrigió en el editor?
 *
 * Desde la fase 2 (D2) el asistente publica el MISMO sermón que el editor
 * corrige; antes publicaba una copia aparte, y lo que el pastor corregía en
 * la copia no lo tocaba nadie. En producción 31 de 41 copias se corrigieron
 * después de publicar (medido 2026-11-30). El asistente escribe su texto en
 * `content` al guardar y al publicar: si ese texto ya no es el que escribió
 * él la última vez, alguien lo corrigió afuera y hay que preguntar.
 *
 * El asistente deja la huella de lo que escribió en
 * `wizardProgress.renderedFingerprint`. Sin huella (sermones de antes, o los
 * unificados) se pregunta si el texto difiere del que escribiría: preguntar
 * de más es mejor que perder un domingo de correcciones.
 */
export function sermonContentFingerprint(text: string): string {
    // FNV-1a de 32 bits sobre el texto sin espacios de más: basta para saber
    // «es el mismo texto»; no es seguridad.
    const s = text.replace(/\s+/g, ' ').trim();
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return `fnv1a:${(h >>> 0).toString(16)}:${s.length}`;
}

export function wizardWouldOverwriteEdits(
    sermon: Pick<Sermon, 'content' | 'wizardProgress'>,
    rendered: string,
): boolean {
    const actual = sermon.content ?? '';
    if (!actual.trim()) return false;
    const huella = sermonContentFingerprint(actual);
    if (huella === sermonContentFingerprint(rendered)) return false;
    return sermon.wizardProgress?.renderedFingerprint !== huella;
}
