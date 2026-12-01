/**
 * Colores del marcador que el pastor elige (amarillo, verde, rosa, azul).
 * Son colores de lápiz que el pastor escoge, fuera del sistema de tokens a
 * propósito (la misma excepción que `colorMap` de `ResourceCard`); en oscuro
 * se apagan. Viven en un `.ts` por la regla de colores en JSX.
 */
export const MARK_COLOR_CLASS: Record<string, string> = {
    yellow: 'bg-yellow-200 dark:bg-yellow-900/50',
    green: 'bg-green-200 dark:bg-green-900/50',
    pink: 'bg-pink-200 dark:bg-pink-900/50',
    blue: 'bg-blue-200 dark:bg-blue-900/50',
};
