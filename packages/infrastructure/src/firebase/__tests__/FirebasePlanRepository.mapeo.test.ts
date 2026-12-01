import { describe, expect, it } from 'vitest';
import { FirebasePlanRepository } from '../FirebasePlanRepository';

// Mapper privado, ejercido por cast como en FirebaseSeriesRepository.test.ts.
const mapear = (data: Record<string, unknown>) =>
    (new FirebasePlanRepository() as unknown as { mapToPlanDefinition(id: string, d: unknown): Record<string, any> })
        .mapToPlanDefinition('pro', data);

describe('FirebasePlanRepository — mapeo (relanzamiento, fase 0)', () => {
    it('conserva la cuota de exégesis y el bono inicial (antes se descartaban)', () => {
        const plan = mapear({
            limits: { exegesisUsdPerMonth: 10, queriesPerMonth: 2000 },
            bonusInitial: { standardPages: 2500, premiumPages: 150, exegesisUsd: 0 },
        });
        expect(plan.limits.exegesisUsdPerMonth).toBe(10);
        expect(plan.bonusInitial).toEqual({ standardPages: 2500, premiumPages: 150, exegesisUsd: 0 });
    });

    it('sin esos campos quedan indefinidos, no en cero', () => {
        const plan = mapear({ limits: {} });
        expect(plan.limits.exegesisUsdPerMonth).toBeUndefined();
        expect(plan.bonusInitial).toBeUndefined();
    });
});
