import { useQuery } from '@tanstack/react-query';
import { getFunctions, httpsCallable } from 'firebase/functions';

export interface SemanaDelEmbudo {
    inicio: string;
    visitas: number;
    registrosIniciados: number;
    altas: number;
    conPrueba: number;
    activadas: number;
    activacion: { sermon: number; estudio: number; consulta: number };
    pagaron: number;
}

export interface Embudo {
    semanas: SemanaDelEmbudo[];
    sinFecha: number;
    generado: string;
}

/** El embudo del relanzamiento por cohorte semanal (`embudoDelRelanzamiento`, super admin). */
export function useEmbudo(semanas: number) {
    return useQuery({
        queryKey: ['admin', 'embudo', semanas],
        queryFn: async () => (await httpsCallable<{ semanas: number }, Embudo>(getFunctions(), 'embudoDelRelanzamiento')({ semanas })).data,
        staleTime: 5 * 60 * 1000,
    });
}
