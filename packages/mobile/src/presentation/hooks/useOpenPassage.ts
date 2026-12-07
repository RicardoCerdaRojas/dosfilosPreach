import { useCallback } from 'react';
import { useRouter, useSegments } from 'expo-router';

import type { PassageRequest } from '@/core/utils/biblePassage';
import { passageParams } from '@/core/utils/biblePassageRoute';

/**
 * Abrir la Biblia de la app en un pasaje, desde cualquier pantalla.
 *
 * Dentro de las pestañas, `navigate`: la Biblia es una pestaña con UNA
 * pantalla (singular en su stack), así que el pedido llega a la que ya está
 * abierta —con su tinta, su versión y su historial— en vez de apilar otra.
 *
 * Fuera de las pestañas (el sermón abierto a pantalla completa, que vive en el
 * stack raíz ENCIMA de ellas), `navigate` agregaría otra copia entera de las
 * pestañas arriba: un lector nuevo, sin historial, y una pila que crece en
 * cada ida y vuelta. `dismissTo` cierra lo que está encima y entrega el pedido
 * a las pestañas que ya existen.
 */
export function useOpenPassage() {
    const router = useRouter();
    const segments = useSegments();
    const insideTabs = segments[0] === '(tabs)';
    return useCallback(
        (request: PassageRequest) => {
            const href = { pathname: '/(tabs)/bible', params: passageParams(request) } as const;
            if (insideTabs) router.navigate(href);
            else router.dismissTo(href);
        },
        [router, insideTabs],
    );
}
