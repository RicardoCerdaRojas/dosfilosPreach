import type { ExegesisQuotaState, VistaDeCuenta } from '@dosfilos/domain';

export type Modo = 'ok' | 'soft-warn' | 'hard-cap' | 'pausada' | 'noIncluida';

/**
 * Qué aviso corresponde; el diálogo usa la misma regla para no contradecir a la
 * tarjeta. Sin exégesis en el plan no es un error: en el acceso esencial está
 * en pausa (aunque haya gastado en la prueba) y en Personal no viene incluida
 * (aunque haya gastado antes con otro plan: el saldo no distingue «agotado» de
 * «nunca tuvo», el plan sí). Con un paquete comprado aparte se muestra su saldo.
 */
export function modoDelAviso(quota: ExegesisQuotaState, vista: Pick<VistaDeCuenta, 'estado' | 'planId'>): Modo {
    if (vista.estado === 'esencial' && quota.packBalanceUsd <= 0) return 'pausada';
    if (quota.noAccess || (vista.planId === PLAN_SIN_EXEGESIS && quota.totalBudgetUsd <= 0)) return 'noIncluida';
    return quota.capState;
}

/** El plan Personal no trae exégesis (`exegesisUsdPerMonth = 0`). */
const PLAN_SIN_EXEGESIS = 'basic';
