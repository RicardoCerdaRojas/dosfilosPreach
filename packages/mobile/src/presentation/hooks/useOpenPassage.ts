import { useCallback } from 'react';
import { useRouter } from 'expo-router';

import type { PassageRequest } from '@/core/utils/biblePassage';
import { passageParams } from '@/core/utils/biblePassageRoute';

/**
 * Abrir la Biblia de la app en un pasaje, desde cualquier pantalla.
 *
 * `navigate` y no `push`: la Biblia es una pestaña con UNA pantalla (singular
 * en su stack), así que el pedido llega a la que ya está abierta —con su
 * tinta, su versión y su historial— en vez de apilar otra encima.
 */
export function useOpenPassage() {
    const router = useRouter();
    return useCallback(
        (request: PassageRequest) => {
            router.navigate({ pathname: '/(tabs)/bible', params: passageParams(request) });
        },
        [router],
    );
}
