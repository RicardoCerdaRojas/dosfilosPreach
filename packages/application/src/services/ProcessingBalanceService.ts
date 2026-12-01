import {
    doc,
    getDoc,
    getFirestore,
    onSnapshot,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { llamarConReintentoDeSesion } from '@dosfilos/infrastructure';
import type { ProcessingBalance, ProcessingMode } from '@dosfilos/domain';

export type { ProcessingMode } from '@dosfilos/domain';

/**
 * Thrown by `consumeExegesis()` when the user's exégesis bucket is
 * insufficient. The UI surfaces an upgrade / pack-purchase modal.
 */
export class InsufficientExegesisCreditsError extends Error {
    readonly code = 'insufficient-exegesis-credits' as const;
    readonly neededUsd: number;
    readonly availableUsd: number;
    constructor(neededUsd: number, availableUsd: number) {
        super(
            `Not enough exegesis credits: needed $${neededUsd.toFixed(4)}, available $${availableUsd.toFixed(4)}`,
        );
        this.neededUsd = neededUsd;
        this.availableUsd = availableUsd;
    }
}

const ZERO_BALANCE: ProcessingBalance = {
    planStandardPages: 0,
    planPremiumPages: 0,
    packStandardPages: 0,
    packPremiumPages: 0,
    standardPagesAvailable: 0,
    premiumPagesAvailable: 0,
    standardSpentTotal: 0,
    premiumSpentTotal: 0,
};

/**
 * Service that manages the per-user `processingBalance` document field.
 *
 * Storage: flat user doc with nested object at `users/{uid}.processingBalance`.
 *
 * Consumption order is **plan first, pack second** — the plan bucket resets
 * monthly via the Stripe invoice webhook, so letting it expire wastes value;
 * the pack bucket persists for 12 months. Writes recompute the legacy
 * `*PagesAvailable` aggregates to keep existing consumers (admin UI, Library
 * banner, upload gate) working without forcing them to know about the new
 * buckets.
 */
export class ProcessingBalanceService {
    private readonly USERS = 'users';

    async getBalance(userId: string): Promise<ProcessingBalance> {
        const db = getFirestore();
        const snap = await getDoc(doc(db, this.USERS, userId));
        if (!snap.exists()) return { ...ZERO_BALANCE };
        return this.normalizeBalance(snap.data()?.processingBalance);
    }

    /**
     * Live subscription to the user's balance. Fires immediately with
     * the current state and again every time `users/{uid}.processingBalance`
     * changes — used by the BalanceBanner so the page count debits as
     * soon as the cloud function writes them, no manual refresh needed.
     *
     * Returns the unsubscribe function — caller should call it on
     * unmount to avoid leaking listeners.
     */
    subscribeToBalance(
        userId: string,
        callback: (balance: ProcessingBalance) => void,
        onError?: (err: Error) => void,
    ): () => void {
        const db = getFirestore();
        return onSnapshot(
            doc(db, this.USERS, userId),
            (snap) => {
                if (!snap.exists()) {
                    callback({ ...ZERO_BALANCE });
                    return;
                }
                callback(this.normalizeBalance(snap.data()?.processingBalance));
            },
            (err) => {
                console.error('[ProcessingBalanceService] subscribe error:', err);
                onError?.(err);
            },
        );
    }

    /**
     * Builds the canonical balance shape from the raw Firestore field,
     * back-filling missing buckets from the legacy
     * `{standardPagesAvailable, premiumPagesAvailable}` representation.
     * Pre-refactor docs only had those — we treat them as pack pages
     * (the conservative choice, since packs persist across plan
     * renewals).
     */
    private normalizeBalance(raw: unknown): ProcessingBalance {
        const balance = (raw ?? undefined) as Partial<ProcessingBalance> | undefined;
        if (!balance) return { ...ZERO_BALANCE };
        const planStandard = balance.planStandardPages ?? 0;
        const planPremium = balance.planPremiumPages ?? 0;
        const packStandard = balance.packStandardPages
            ?? balance.standardPagesAvailable
            ?? 0;
        const packPremium = balance.packPremiumPages
            ?? balance.premiumPagesAvailable
            ?? 0;
        // Exegesis bucket — defaults to 0 / undefined for legacy users
        // who haven't been migrated yet. The reserve UC treats 0 as
        // "no access" + throws InsufficientExegesisCreditsError.
        const planExegesis = balance.planExegesisUsd ?? 0;
        const packExegesis = balance.packExegesisUsd ?? 0;
        const exegesisAvailable = balance.exegesisUsdAvailable
            ?? (planExegesis + packExegesis);
        return {
            planStandardPages: planStandard,
            planPremiumPages: planPremium,
            packStandardPages: packStandard,
            packPremiumPages: packPremium,
            standardPagesAvailable: planStandard + packStandard,
            premiumPagesAvailable: planPremium + packPremium,
            standardSpentTotal: balance.standardSpentTotal ?? 0,
            premiumSpentTotal: balance.premiumSpentTotal ?? 0,
            planExegesisUsd: planExegesis,
            packExegesisUsd: packExegesis,
            exegesisUsdAvailable: exegesisAvailable,
            exegesisSpentTotalUsd: balance.exegesisSpentTotalUsd ?? 0,
            updatedAt: balance.updatedAt,
        };
    }

    /**
     * Returns true when the user can afford the given page count in the given
     * mode (plan + pack combined) without dipping below zero.
     */
    async hasCapacity(userId: string, mode: ProcessingMode, pages: number): Promise<boolean> {
        const balance = await this.getBalance(userId);
        const available = mode === 'standard'
            ? balance.standardPagesAvailable
            : balance.premiumPagesAvailable;
        return available >= pages;
    }

    // `consume`, `addPack` y `setPlanQuota` escribían el saldo de páginas
    // desde el navegador. No los llamaba nadie (el consumo y los abonos los
    // hace el servidor) y desde la fase 1 del relanzamiento las reglas
    // cierran `processingBalance` al cliente: se quitaron.

    // ── Exégesis bucket (USD-based, separate from page buckets) ──
    //
    // Same plan-first / pack-second consumption order as pages. Same
    // dual-write pattern (plan + pack + aggregate available + lifetime
    // total). Storage = nested USD scalars on `processingBalance` per
    // the schema added in PR #112 (Fase 1 of the EXEGESIS_PRICING
    // roadmap).

    /**
     * Returns true when the user has at least `costUsd` available
     * across plan + pack exégesis budgets.
     */
    async hasExegesisCapacity(userId: string, costUsd: number): Promise<boolean> {
        const balance = await this.getBalance(userId);
        const available = (balance.exegesisUsdAvailable ?? 0);
        return available >= costUsd;
    }

    /**
     * Reserva el costo de una operación de exégesis EN EL SERVIDOR
     * (`abrirReservaDeExegesis`, fase «el cobro de la exégesis pasa al
     * servidor», 2026-10-17). El servidor toma el costo de su catálogo, no de
     * acá: `costUsd` queda sólo para quien llama (telemetría).
     *
     * Lanza `InsufficientExegesisCreditsError` cuando el saldo no alcanza, como
     * antes, así el aviso de compra de `StepCard` sigue igual. `reservaId` hace
     * idempotente un reintento: no cobra dos veces.
     */
    async consumeExegesis(
        _userId: string,
        _costUsd: number,
        reserva: { operation: string; reservaId: string },
    ): Promise<void> {
        const abrir = httpsCallable<{ operacion: string; reservaId: string }, unknown>(getFunctions(), 'abrirReservaDeExegesis');
        try {
            // Idempotente por `reservaId`: reintentar tras renovar la sesión no cobra dos veces.
            await llamarConReintentoDeSesion(() => abrir({ operacion: reserva.operation, reservaId: reserva.reservaId }));
        } catch (err) {
            const e = err as { code?: string; details?: { reason?: string; neededUsd?: number; availableUsd?: number } };
            if (e.code === 'functions/resource-exhausted' && e.details?.reason === 'insufficient-exegesis-credits') {
                throw new InsufficientExegesisCreditsError(Number(e.details.neededUsd ?? 0), Number(e.details.availableUsd ?? 0));
            }
            // La web puede salir antes que las funciones en el deploy: mientras
            // el callable no exista, la operación sigue sin reserva (el
            // servidor está en sombra y sólo lo anota).
            if (e.code === 'functions/not-found') {
                console.warn('[ProcessingBalanceService] abrirReservaDeExegesis todavía no existe; sigue sin reserva');
                return;
            }
            throw err;
        }
    }

    /**
     * Devuelve una reserva cuyo modelo nunca se llamó
     * (`liberarReservaDeExegesis`). El servidor decide si corresponde: sabe si
     * el modelo se contactó, y lo de una reserva ya usada no vuelve.
     */
    async refundExegesis(_userId: string, _costUsd: number, reserva: { reservaId: string }): Promise<void> {
        const liberar = httpsCallable<{ reservaId: string }, unknown>(getFunctions(), 'liberarReservaDeExegesis');
        await llamarConReintentoDeSesion(() => liberar({ reservaId: reserva.reservaId }));
    }

    // `addExegesisPack` y `setExegesisPlanQuota` vivían acá y subían el saldo
    // desde el navegador. No los llamaba nadie (los abonos los hace el
    // servidor: webhook de Stripe, cuota mensual) y desde #785 las reglas los
    // rechazan. Se quitaron con el cobro en el servidor (2026-10-17).
}

export const processingBalanceService = new ProcessingBalanceService();
