import type { ConfessionSection, DoctrineLevel } from '../entities/Confession';

/**
 * Revisión de los niveles doctrinales que propone el asistente (2026-12-05).
 *
 * El fundador revisa solo las distintivas (D4 del plan de confesiones) y
 * aprueba el resto en lote. Estas funciones deciden qué se ve con cada
 * filtro y qué se puede aprobar; el panel y la función del servidor usan la
 * misma regla de «aprobable».
 */

export type FiltroDeSecciones = 'all' | 'pending' | 'untagged' | DoctrineLevel;

export const FILTROS_DE_SECCIONES: readonly FiltroDeSecciones[] = [
    'all',
    'pending',
    'untagged',
    'core',
    'distinctive',
    'open-evangelical',
];

type ConNivel = Pick<ConfessionSection, 'doctrineLevel' | 'reviewStatus'>;

const NIVELES: ReadonlySet<string> = new Set<DoctrineLevel>(['core', 'distinctive', 'open-evangelical']);

/** Tiene un nivel válido propuesto y todavía no está aprobada. */
export function esAprobable(seccion: ConNivel): boolean {
    return !!seccion.doctrineLevel && NIVELES.has(seccion.doctrineLevel) && seccion.reviewStatus !== 'reviewed';
}

export function filtrarSecciones<T extends ConNivel>(secciones: readonly T[], filtro: FiltroDeSecciones): T[] {
    switch (filtro) {
        case 'all':
            return [...secciones];
        case 'pending':
            return secciones.filter(esAprobable);
        case 'untagged':
            return secciones.filter((s) => !s.doctrineLevel);
        default:
            return secciones.filter((s) => s.doctrineLevel === filtro);
    }
}

/** Avance del etiquetado y la revisión de una confesión, contado en el servidor. */
export interface ProgresoDeSecciones {
    total: number;
    /** Con nivel doctrinal asignado. */
    etiquetadas: number;
    /** Marcadas «revisada». */
    revisadas: number;
}

export function sinEtiquetar(p: ProgresoDeSecciones): number {
    return Math.max(0, p.total - p.etiquetadas);
}

export function porRevisar(p: ProgresoDeSecciones): number {
    return Math.max(0, p.etiquetadas - p.revisadas);
}
