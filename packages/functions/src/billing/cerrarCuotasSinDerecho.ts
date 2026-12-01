/**
 * Cierra la cuota del PLAN de las cuentas que ya no tienen derecho a ella
 * (relanzamiento, fase 1): la prueba vencida, la suscripción terminada, la
 * gracia por pago fallido vencida. Antes, un cancelado o moroso seguía
 * gastando lo que le quedaba del mes, y lo mismo haría una prueba vencida con
 * sus US$6 de exégesis.
 *
 * Solo los baldes del plan: los paquetes comprados son del pastor y se
 * conservan. Corre una vez al día; no hace falta exactitud al minuto (la
 * regla de acceso ya vence por fecha) y no depende de que llegue un evento.
 *
 * Recorre todos los usuarios: hoy son decenas. Con miles, filtrar por los
 * que tienen saldo de plan (`processingBalance.planExegesisUsd > 0`, etc.).
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore, FieldValue, type Firestore } from 'firebase-admin/firestore';
import { derechoEfectivo } from './derechoEfectivo';
import { setPlanQuotaAdmin, setExegesisPlanQuotaAdmin } from '../library/processingBalance';

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** ¿Esta cuenta tiene saldo de plan sin derecho a él? Puro. */
export function tieneCuotaSinDerecho(cuenta: FirebaseFirestore.DocumentData, ahora: Date): boolean {
    const derecho = derechoEfectivo(cuenta, ahora);
    if (derecho.situacion !== 'esencial') return false;
    // `past_due` que llegó antes que `invoice.payment_failed`: todavía no se
    // sabe desde cuándo corre la gracia. Se espera a la fecha; no se cierra.
    if (derecho.motivo === 'stripe-mora-sin-fecha') return false;
    const b = cuenta.processingBalance ?? {};
    return num(b.planStandardPages) > 0 || num(b.planPremiumPages) > 0 || num(b.planExegesisUsd) > 0;
}

export async function cerrarCuotas(db: Firestore, ahora: Date): Promise<{ revisadas: number; cerradas: number; fallidas: number }> {
    const r = { revisadas: 0, cerradas: 0, fallidas: 0 };
    const usuarios = await db.collection('users').get();
    for (const u of usuarios.docs) {
        r.revisadas++;
        if (!tieneCuotaSinDerecho(u.data(), ahora)) continue;
        try {
            await setPlanQuotaAdmin(u.id, 'standard', 0);
            await setPlanQuotaAdmin(u.id, 'premium', 0);
            await setExegesisPlanQuotaAdmin(u.id, 0);
            r.cerradas++;
            console.log(`[cerrarCuotasSinDerecho] ${u.id.substring(0, 8)}… cuota de plan en cero (${derechoEfectivo(u.data(), ahora).motivo})`);
        } catch (error) {
            r.fallidas++;
            console.error(`[cerrarCuotasSinDerecho] ${u.id.substring(0, 8)}… no se pudo cerrar`, error);
        }
    }
    await db.collection('cierres_de_cuota').doc(String(ahora.getTime())).set({ ...r, corrida: FieldValue.serverTimestamp() });
    return r;
}

export const cerrarCuotasSinDerecho = onSchedule(
    { schedule: '30 4 * * *', timeZone: 'America/Santiago', region: 'us-central1', memory: '256MiB', timeoutSeconds: 300 },
    async () => {
        const r = await cerrarCuotas(getFirestore(), new Date());
        console.log(`[cerrarCuotasSinDerecho] ${r.cerradas} cerradas de ${r.revisadas} revisadas, ${r.fallidas} fallidas`);
    },
);
