import { getFunctions, httpsCallable } from 'firebase/functions';

export interface SemanaDelEmbudo {
    /** Lunes de la semana de alta, AAAA-MM-DD (UTC). */
    inicio: string;
    visitas: number;
    registrosIniciados: number;
    altas: number;
    conPrueba: number;
    activadas: number;
    activacion: { sermon: number; estudio: number; consulta: number };
    pagaron: number;
}

/** Las cuentas que recibieron el regalo del relanzamiento (fase 5): lo que hicieron DESPUÉS. */
export interface RegaloDelEmbudo {
    recibieron: number;
    volvieron: number;
    activaron: number;
    pagaron: number;
}

export interface Embudo {
    semanas: SemanaDelEmbudo[];
    sinFecha: number;
    regalo: RegaloDelEmbudo;
    generado: string;
}

/**
 * El embudo del relanzamiento por cohorte semanal (fase 4). Lo calcula el
 * servidor (`embudoDelRelanzamiento`, solo super admin).
 */
export async function leerEmbudoDelRelanzamiento(semanas: number): Promise<Embudo> {
    const leer = httpsCallable<{ semanas: number }, Embudo>(getFunctions(), 'embudoDelRelanzamiento');
    return (await leer({ semanas })).data;
}
