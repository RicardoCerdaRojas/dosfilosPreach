import type { Sermon } from '../entities/Sermon';

/**
 * Lo que se pierde al borrar un sermón, para decirlo ANTES (fase 2.6, E9).
 * Antes la confirmación decía solo «no se puede deshacer»: borrar el
 * borrador de un estudio se llevaba el estudio entero, el enlace compartido
 * dejaba de abrir y el plan de la serie quedaba apuntando a la nada, sin aviso.
 *
 * Las versiones NO se borran (quedan sueltas); se cuentan para decirlo.
 */
export interface SermonDeleteImpact {
    /** Versiones para otra ocasión que salieron de este sermón (se conservan). */
    versions: number;
    /** Tiene el estudio del asistente (exégesis, homilética, borrador). */
    hasStudy: boolean;
    /** El enlace compartido deja de abrir. */
    isShared: boolean;
    /** Está en una serie: la perícopa del plan queda libre. */
    inSeries: boolean;
    /** Cuántas veces se registró como predicado. */
    timesPreached: number;
}

export function sermonDeleteImpact(
    sermon: Pick<Sermon, 'id' | 'wizardProgress' | 'isShared' | 'seriesId'> & {
        preachingHistory?: readonly unknown[] | undefined;
        /** El resumen de la lista no trae el historial; trae la cuenta. */
        timesPreached?: number | undefined;
    },
    all: ReadonlyArray<Pick<Sermon, 'id' | 'versionOf'>> = [],
): SermonDeleteImpact {
    return {
        versions: all.filter((s) => s.versionOf === sermon.id && s.id !== sermon.id).length,
        hasStudy: !!sermon.wizardProgress,
        isShared: !!sermon.isShared,
        inSeries: !!sermon.seriesId,
        timesPreached: Math.max(sermon.preachingHistory?.length ?? 0, sermon.timesPreached ?? 0),
    };
}
