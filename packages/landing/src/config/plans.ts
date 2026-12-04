// Los planes pagados para el landing (relanzamiento, fase 5).
//
// FUENTE: la colección `plans/` de producción, leída el 2026-12-03:
//   Personal 9 / Pro 14,99 / Equipo 44,99 al mes (90 / 150 / 450 al año).
// La app lee `plans/` en vivo; el landing es estático y copia estos valores.
// Una prueba (web: src/__tests__/preciosDelLanding.test.ts) los compara con
// `domain/config/planMetadata.ts` para que no vuelvan a separarse.
//
// Solo se afirma lo que el producto entrega: no hay plan gratuito (la prueba
// completa de 30 días, sin tarjeta, es para todos) y Equipo NO promete varios
// usuarios (no existe todavía).
//
// STUDY_UNIT_USD = $2 (domain). Exegesis "estudios" = exegesisUsdPerMonth / 2.

export type Lang = 'es' | 'en';

export interface PlanFeature {
    es: string;
    en: string;
}

export interface MarketingPlan {
    /** Legacy Firestore id used by the app's checkout (?plan=<id>). */
    id: string;
    name: { es: string; en: string };
    description: { es: string; en: string };
    /** Monthly price in USD. */
    priceMonthly: number;
    sortOrder: number;
    isPopular: boolean;
    /** Included monthly processing quota. */
    standardPagesPerMonth: number;
    premiumPagesPerMonth: number;
    /** USD allowance for the exégesis bucket (→ "estudios" at $2 each). */
    exegesisUsdPerMonth: number;
    /** Libros en la biblioteca personal. */
    libraryDocsLimit: number;
    /** Consultas al mes (biblioteca y tutores); -1 = sin límite. */
    queriesPerMonth: number;
    features: PlanFeature[];
}

const F = {
    sermones: { es: 'Sermones y series sin límite', en: 'Unlimited sermons and series' },
    impreso: { es: 'Sermón impreso con diseño de libro y enlace para compartir', en: 'Book-style printed sermon and a link to share' },
    citas: { es: 'Cada cita con su página, comprobable con un clic', en: 'Every citation with its page, checkable in one click' },
    idiomas5: { es: 'Griego y hebreo: 5 sesiones de cada uno al mes', en: 'Greek and Hebrew: 5 sessions of each per month' },
    idiomasLibre: { es: 'Griego y hebreo sin límite', en: 'Unlimited Greek and Hebrew' },
    todoPersonal: { es: 'Todo lo de Personal', en: 'Everything in Personal' },
    todoPro: { es: 'Todo lo de Pro', en: 'Everything in Pro' },
};

export const MARKETING_PLANS: MarketingPlan[] = [
    {
        id: 'basic',
        name: { es: 'Personal', en: 'Personal' },
        description: {
            es: 'Para tu estudio personal con biblioteca propia',
            en: 'For your personal study with your own library',
        },
        priceMonthly: 9,
        sortOrder: 0,
        isPopular: false,
        standardPagesPerMonth: 800,
        premiumPagesPerMonth: 40,
        exegesisUsdPerMonth: 0,
        libraryDocsLimit: 15,
        queriesPerMonth: 500,
        features: [F.citas, F.sermones, F.impreso, F.idiomas5],
    },
    {
        id: 'pro',
        name: { es: 'Pro', en: 'Pro' },
        description: {
            es: 'Para pastores que predican cada semana',
            en: 'For pastors who preach every week',
        },
        priceMonthly: 14.99,
        sortOrder: 1,
        isPopular: true,
        standardPagesPerMonth: 2_500,
        premiumPagesPerMonth: 150,
        exegesisUsdPerMonth: 10,
        libraryDocsLimit: 50,
        queriesPerMonth: 2_000,
        features: [F.todoPersonal, F.idiomasLibre],
    },
    {
        id: 'team',
        name: { es: 'Equipo', en: 'Team' },
        description: {
            es: 'Para quien estudia mucho: más libros, más estudios y consultas sin límite',
            en: 'For heavy study: more books, more studies and unlimited queries',
        },
        priceMonthly: 44.99,
        sortOrder: 2,
        isPopular: false,
        standardPagesPerMonth: 5_000,
        premiumPagesPerMonth: 300,
        exegesisUsdPerMonth: 30,
        libraryDocsLimit: 200,
        queriesPerMonth: -1,
        features: [F.todoPro, F.idiomasLibre],
    },
];

/** $2 per study, mirrors domain STUDY_UNIT_USD. */
export const STUDY_UNIT_USD = 2;
