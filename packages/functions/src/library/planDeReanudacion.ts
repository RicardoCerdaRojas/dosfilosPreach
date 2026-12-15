/**
 * Desde dónde retoma una extracción en cola que se cortó.
 *
 * POR QUÉ EXISTE. Una cadena que muere —sin saldo del modelo, tres intentos
 * fallidos de un rango, o el barrido que la da por caída— deja en Storage los
 * rangos ya leídos bajo su `runId`. Hasta ahora la única salida desde la app
 * era reprocesar el libro, que arranca una corrida NUEVA y vuelve a leer y a
 * pagar todo. En el incidente del 2026-09-16 eso habría repetido 1 318 páginas.
 *
 * CÓMO RETOMA. No calcula «el rango que falta»: vuelve a encolar el ÚLTIMO
 * rango que quedó hecho, con el mismo `runId`. `procesarRango` ve que ese rango
 * ya está escrito, se salta la lectura sin pagar y encola el siguiente con la
 * regla de siempre. Así la reanudación no tiene una regla de «qué sigue»
 * propia que pueda desalinearse de la de la cadena; reusa la única que hay.
 * Si la cadena murió antes de terminar su primer rango, arranca por el primero.
 *
 * Es puro para poder probar cada caso sin la plataforma.
 */

import { TANDA_INICIAL } from './calibrarTanda';
import { primerRango } from './planDeRangos';
import type { CargaDeRango } from './procesarRango';

/**
 * Los motivos de fallo que dejan los rangos en Storage. Los demás (`timeout`
 * de la pasada única, libro vacío, función pausada por el plan) no son una
 * cadena a medias: se reprocesan.
 */
export const MOTIVOS_REANUDABLES = ['sin-saldo', 'error', 'stalled'] as const;

/** Lo del recurso que hace falta para decidir. */
export interface RecursoParaReanudar {
    textExtractionStatus?: string;
    extractionFailureReason?: string | null;
    extractionRunId?: string;
    paginasPorTanda?: number;
    /** Densidad más alta medida en la corrida; la guarda la cadena al calibrar. */
    densidadMaximaDeCorrida?: number;
    extractionProgress?: {
        totalPaginas?: number;
        ultimoRango?: string | null;
    } | null;
}

export type PlanDeReanudacion =
    | {
        ok: true;
        carga: CargaDeRango;
        /**
         * El rango cuyo archivo tiene que existir para que retomar tenga
         * sentido. `null` cuando se arranca por el primero: no hay nada que
         * buscar.
         */
        rangoQueDebeExistir: { desde: number; hasta: number } | null;
    }
    | { ok: false; motivo: string };

/** «12-35» → { desde: 12, hasta: 35 }. `null` si no es un rango válido. */
export function leerRango(texto: string | null | undefined): { desde: number; hasta: number } | null {
    const m = /^(\d+)-(\d+)$/.exec(String(texto ?? '').trim());
    if (!m) return null;
    const desde = Number(m[1]);
    const hasta = Number(m[2]);
    if (desde < 1 || hasta < desde) return null;
    return { desde, hasta };
}

export function planDeReanudacion(resourceId: string, recurso: RecursoParaReanudar): PlanDeReanudacion {
    if (recurso.textExtractionStatus !== 'failed') {
        return { ok: false, motivo: 'la extracción no está detenida' };
    }
    const motivo = recurso.extractionFailureReason ?? '';
    if (!(MOTIVOS_REANUDABLES as readonly string[]).includes(motivo)) {
        return { ok: false, motivo: 'este fallo no deja nada que continuar; hay que volver a procesarlo' };
    }
    const runId = recurso.extractionRunId;
    const totalPaginas = recurso.extractionProgress?.totalPaginas;
    if (!runId || !recurso.extractionProgress || !totalPaginas || totalPaginas <= 0) {
        // Sin avance no fue una cadena: fue la pasada única, que no guarda
        // rangos.
        return { ok: false, motivo: 'no hay una lectura en cola que continuar' };
    }

    const tamano = recurso.paginasPorTanda && recurso.paginasPorTanda > 0
        ? recurso.paginasPorTanda
        : TANDA_INICIAL;
    // Sin la densidad, el primer rango nuevo calibraría solo con lo suyo y
    // podría agrandar la tanda más de lo que aguantan las páginas densas ya
    // vistas: una llamada pagada que se corta y hay que partir.
    const densidadMaxima = recurso.densidadMaximaDeCorrida && recurso.densidadMaximaDeCorrida > 0
        ? recurso.densidadMaximaDeCorrida
        : null;

    const ultimo = recurso.extractionProgress.ultimoRango;
    if (ultimo == null) {
        const primero = primerRango(tamano, totalPaginas);
        if (!primero) return { ok: false, motivo: 'no hay una lectura en cola que continuar' };
        return {
            ok: true,
            carga: { resourceId, runId, totalPaginas, desde: primero.desde, hasta: primero.hasta, tamano, densidadMaxima },
            rangoQueDebeExistir: null,
        };
    }

    const rango = leerRango(ultimo);
    if (!rango || rango.hasta > totalPaginas) {
        return { ok: false, motivo: 'el avance guardado no es legible' };
    }
    return {
        ok: true,
        carga: { resourceId, runId, totalPaginas, desde: rango.desde, hasta: rango.hasta, tamano, densidadMaxima },
        rangoQueDebeExistir: rango,
    };
}

/**
 * Cuánto estuvo parada una cadena cortada: desde su último latido (el último
 * tramo que avanzó) hasta que se reanuda. Sin latido, cero. Pura.
 */
export function pausaDeLaCadena(ultimoLatido: Date | null, ahora: Date): number {
    if (!ultimoLatido) return 0;
    return Math.max(0, ahora.getTime() - ultimoLatido.getTime());
}

/**
 * El inicio corrido por la pausa. «Procesando hace…» y el ritmo con que la
 * tarjeta calcula lo que falta se miden desde `processingStartedAt`: sin esto,
 * un libro que esperó una noche a que se recargara el saldo decía «hace 9 h»
 * y proyectaba horas de más. Nunca queda en el futuro. Pura.
 */
export function inicioSinLaPausa(inicio: Date | null, pausaMs: number, ahora: Date): Date | null {
    if (!inicio) return null;
    return new Date(Math.min(ahora.getTime(), inicio.getTime() + pausaMs));
}
