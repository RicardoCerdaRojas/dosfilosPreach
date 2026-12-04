/**
 * Domain - Plan Metadata
 * Pure TypeScript types and configuration
 *
 * Precios e ids de Stripe copiados de `plans/` en producción (2026-12-03):
 * Personal 9 / Pro 14,99 / Equipo 44,99. La app cobra con lo que lee de
 * Firestore; esta copia la usa el landing estático, y una prueba (web,
 * preciosDelLanding) impide que vuelvan a separarse.
 */

export interface PlanMetadata {
    id: string;
    name: string;
    description: string;
    priceMonthly: number;
    stripePriceId: string | null;
    features: string[];
    sortOrder: number;
    isPublic: boolean;
    hasFreeTrial: boolean;
    trialDays: number;
}

export const PLAN_CONFIGS: Record<string, PlanMetadata> = {
    basic: {
        // Legacy ID retained from pre-Hito-4. Display label is
        // "Personal" — see `planIds.ts` for the canonical mapping.
        id: 'basic',
        name: 'Personal',
        description: 'Para tu estudio personal con biblioteca propia',
        priceMonthly: 9,
        stripePriceId: 'price_1TQqnE08MCNNnSDLuJzaqRDh',
        features: [
            'sermon:create',
            'sermon:export_pdf',
            'library:upload',
        ],
        sortOrder: 0,
        isPublic: true,
        hasFreeTrial: true,
        trialDays: 30,
    },
    pro: {
        id: 'pro',
        name: 'Pro',
        description: 'Para pastores que predican cada semana',
        priceMonthly: 14.99,
        stripePriceId: 'price_1Snh5U08MCNNnSDLVggbHmWm',
        features: [
            'sermon:create',
            'sermon:ai_assistant',
            'sermon:export_pdf',
            'library:upload',
            'library:semantic_search',
        ],
        sortOrder: 1,
        isPublic: true,
        hasFreeTrial: true,
        trialDays: 30,
    },
    team: {
        // Legacy ID retained from pre-Hito-4. Display label is
        // "Equipo" — see `planIds.ts`.
        id: 'team',
        name: 'Equipo',
        description: 'Para quien estudia mucho: más libros, más estudios y consultas sin límite',
        priceMonthly: 44.99,
        stripePriceId: 'price_1TQqsS08MCNNnSDLEnA83nUM',
        features: [
            'sermon:create',
            'sermon:ai_assistant',
            'sermon:advanced_homiletics',
            'sermon:export_pdf',
            'sermon:custom_templates',
            'library:upload',
            'library:semantic_search',
        ],
        sortOrder: 2,
        isPublic: true,
        hasFreeTrial: true,
        trialDays: 30,
    },
    // Legacy plans - keep for backward compatibility
    free: {
        id: 'free',
        name: 'Gratis (Legacy)',
        description: 'Plan legacy - migrar a Basic',
        priceMonthly: 0,
        stripePriceId: null,
        features: [
            'sermon:create',
            'sermon:export_pdf',
            'library:upload',
        ],
        sortOrder: 99,
        isPublic: false,
        hasFreeTrial: false,
        trialDays: 0,
    },
    starter: {
        id: 'starter',
        name: 'Pro (Legacy)',
        description: 'Plan legacy - migrar a Pro',
        priceMonthly: 9.99,
        stripePriceId: 'price_1SgDfo08MCNNnSDLK3WLKKb9',
        features: [
            'sermon:create',
            'sermon:ai_assistant',
            'sermon:export_pdf',
            'library:upload',
            'library:semantic_search',
        ],
        sortOrder: 99,
        isPublic: false,
        hasFreeTrial: false,
        trialDays: 0,
    },
};

/**
 * Get plan metadata by ID
 * @throws Error if plan not found
 */
export function getPlanMetadata(planId: string): PlanMetadata {
    const plan = PLAN_CONFIGS[planId];
    if (!plan) {
        throw new Error(`Plan not found: ${planId}`);
    }
    return plan;
}

/**
 * Get all public plans
 */
export function getPublicPlans(): PlanMetadata[] {
    return Object.values(PLAN_CONFIGS)
        .filter(plan => plan.isPublic)
        .sort((a, b) => a.sortOrder - b.sortOrder);
}

/**
 * Validate if a plan ID is valid
 */
export function isValidPlan(planId: string): boolean {
    return planId in PLAN_CONFIGS;
}

/**
 * Check if a plan requires payment
 */
export function isPaidPlan(planId: string): boolean {
    const plan = PLAN_CONFIGS[planId];
    return plan ? plan.priceMonthly > 0 : false;
}
