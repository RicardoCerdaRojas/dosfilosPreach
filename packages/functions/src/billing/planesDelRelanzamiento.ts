/**
 * Los dos planes que el relanzamiento agrega (fase 1, docs/FASE_RELANZAMIENTO_2026-12.md §4):
 * los LÍMITES de cada uno. Única fuente para el script que los siembra en
 * `plans/` y para el alta, que deja los baldes de la prueba.
 *
 * - `prueba`: las funciones de Pro con topes de prueba (decisiones D1 y D2).
 * - `esencial`: lo del pastor sigue a mano; se pausa lo que genera trabajo
 *   nuevo con costo, con 20 consultas al mes (decisión D3).
 *
 * Los módulos y funciones de cada plan se copian al sembrar: los de Pro para
 * la prueba y los de Free para el esencial.
 */

export const LIMITES_DE_PRUEBA = {
    queriesPerMonth: 300,
    libraryDocsLimit: 15,
    libraryStorageMB: 500,
    standardPagesPerMonth: 1000,
    premiumPagesPerMonth: 100,
    exegesisUsdPerMonth: 6,
    greekSessionsPerMonth: -1,
    hebrewSessionsPerMonth: -1,
    sermonsPerMonth: -1,
    maxPreachingPlansPerMonth: -1,
} as const;

export const LIMITES_ESENCIALES = {
    queriesPerMonth: 20,
    libraryDocsLimit: 0,
    libraryStorageMB: 0,
    standardPagesPerMonth: 0,
    premiumPagesPerMonth: 0,
    exegesisUsdPerMonth: 0,
    greekSessionsPerMonth: 2,
    hebrewSessionsPerMonth: 2,
    // Los sermones no tienen tope: nunca se retiene el trabajo del pastor.
    sermonsPerMonth: -1,
    maxPreachingPlansPerMonth: 0,
    maxPreachingPlans: 0,
} as const;
