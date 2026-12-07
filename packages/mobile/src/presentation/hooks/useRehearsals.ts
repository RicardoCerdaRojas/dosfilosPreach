import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { readRehearsals, saveRehearsal, type Rehearsal } from '@/data/offline/rehearsals';

export type { Rehearsal };

/** Los ensayos guardados en este iPad, el más nuevo primero. */
export const useRehearsals = (sermonId: string) =>
    useQuery({
        queryKey: ['rehearsals', sermonId],
        queryFn: () => readRehearsals(sermonId),
        enabled: !!sermonId,
        staleTime: Infinity,
    });

export const useSaveRehearsal = (sermonId: string) => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (entry: Rehearsal) => saveRehearsal(sermonId, entry),
        onSuccess: (list) => queryClient.setQueryData(['rehearsals', sermonId], list),
    });
};
