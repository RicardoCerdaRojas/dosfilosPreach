import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { PLAN_DE_RESPALDO, derechoEfectivo } from '../../billing/derechoEfectivo';

/**
 * La cuota de consultas del mes, la misma que usa el chat de Facultad
 * (`plan.limits.queriesPerMonth` contra `users/{uid}/usage_counters/{AAAA-MM}`).
 *
 * Una pregunta a la biblioteca cuenta como una consulta de Facultad: es la
 * misma cosa (preguntar a los libros) y no se cobra distinto. A diferencia de
 * Facultad, que lo revisa en el navegador, acá lo revisa el servidor.
 */

export function periodoActual(fecha: Date = new Date()): string {
    return `${fecha.getUTCFullYear()}-${String(fecha.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** `null` si puede consultar; si no, el motivo para el usuario. */
export function motivoSinCuota(limite: number | undefined, usadas: number): string | null {
    if (limite === undefined || limite < 0) return null;   // ilimitado
    if (usadas < limite) return null;
    return `Alcanzaste tu límite de ${limite} consultas este mes.`;
}

export async function revisarCuota(userId: string): Promise<string | null> {
    const db = getFirestore();
    const usuario = (await db.collection('users').doc(userId).get()).data();
    // Igual que Facultad (`UsageLimitsService.canQuery`): rige el plan que da
    // `derechoEfectivo` (un cancelado o una cuenta sin plan van al esencial).
    const planId = derechoEfectivo(usuario ?? null, new Date()).planId;
    let [plan, contador] = await Promise.all([
        db.collection('plans').doc(planId).get(),
        db.doc(`users/${userId}/usage_counters/${periodoActual()}`).get(),
    ]);
    const respaldo = PLAN_DE_RESPALDO[planId];
    if (!plan.exists && respaldo) {
        console.error(`[cuotaDeConsultas] falta plans/${planId}; rige plans/${respaldo}`);
        plan = await db.collection('plans').doc(respaldo).get();
    }
    // Como Facultad: sin plan no se consulta.
    if (!plan.exists) return 'No encontramos tu plan. Escríbenos si el problema sigue.';
    const limite = plan.data()?.limits?.queriesPerMonth as number | undefined;
    return motivoSinCuota(limite, Number(contador.data()?.queriesUsed ?? 0));
}

/** Suma una consulta, igual que `incrementUsage`. Sólo después de una respuesta. */
export async function sumarConsulta(userId: string): Promise<void> {
    const periodKey = periodoActual();
    const ahora = new Date();
    await getFirestore().doc(`users/${userId}/usage_counters/${periodKey}`).set({
        userId,
        periodKey,
        queriesUsed: FieldValue.increment(1),
        lastEventAt: ahora,
    }, { merge: true });
}

/**
 * Revisa y suma UNA consulta en la misma transacción (fase 2 del
 * relanzamiento, la lectura del asistente en el acceso esencial). Revisar y
 * después sumar dejaba pasar N llamadas en paralelo con la última consulta
 * disponible. Devuelve el motivo si no quedan; si quedan, ya la contó.
 */
export async function reservarConsulta(userId: string): Promise<string | null> {
    const db = getFirestore();
    const usuario = (await db.collection('users').doc(userId).get()).data();
    const planId = derechoEfectivo(usuario ?? null, new Date()).planId;
    let plan = await db.collection('plans').doc(planId).get();
    const respaldo = PLAN_DE_RESPALDO[planId];
    if (!plan.exists && respaldo) plan = await db.collection('plans').doc(respaldo).get();
    if (!plan.exists) return 'No encontramos tu plan. Escríbenos si el problema sigue.';
    const limite = plan.data()?.limits?.queriesPerMonth as number | undefined;
    const periodKey = periodoActual();
    const ref = db.doc(`users/${userId}/usage_counters/${periodKey}`);
    return db.runTransaction(async (tx) => {
        const usadas = Number((await tx.get(ref)).data()?.queriesUsed ?? 0);
        const motivo = motivoSinCuota(limite, usadas);
        if (motivo) return motivo;
        tx.set(ref, { userId, periodKey, queriesUsed: FieldValue.increment(1), lastEventAt: new Date() }, { merge: true });
        return null;
    });
}
