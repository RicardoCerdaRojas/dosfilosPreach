import { useQuery } from '@tanstack/react-query';
import { leerEmbudoDelRelanzamiento } from '@dosfilos/application';

export type { Embudo, SemanaDelEmbudo } from '@dosfilos/application';

/** El embudo del relanzamiento por cohorte semanal (super admin). */
export function useEmbudo(semanas: number) {
    return useQuery({
        queryKey: ['admin', 'embudo', semanas],
        queryFn: () => leerEmbudoDelRelanzamiento(semanas),
        staleTime: 5 * 60 * 1000,
    });
}
