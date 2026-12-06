import type { SermonSummary } from '@/domain/models/sermon.model';

/**
 * Un renglón de la lista cacheada después de registrar (+1) o deshacer (-1)
 * una predicación, sin esperar al servidor (sin red la escritura no resuelve).
 *
 * La última predicación también: el inicio deja de ofrecer el sermón con
 * fecha de hoy en cuanto se registra (T1). Al deshacer, si era la última, se
 * borra: la anterior no se sabe sin el historial (la próxima lectura de la
 * lista la trae) y «no predicado desde su fecha» vuelve a ser cierto.
 */
export function bumpPreached(s: SermonSummary, id: string, delta: number, at: Date): SermonSummary {
    if (s.id !== id) return s;
    const timesPreached = Math.max(0, s.timesPreached + delta);
    const lastPreachedAt =
        delta > 0
            ? !s.lastPreachedAt || at > s.lastPreachedAt
                ? at
                : s.lastPreachedAt
            : timesPreached === 0 || s.lastPreachedAt?.getTime() === at.getTime()
              ? undefined
              : s.lastPreachedAt;
    return { ...s, timesPreached, lastPreachedAt };
}
