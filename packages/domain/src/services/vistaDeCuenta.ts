/**
 * Lo que el pastor VE de su cuenta (relanzamiento, fase 2 —
 * docs/FASE_RELANZAMIENTO_2026-12.md §5). Se deriva de `derechoEfectivo`: la
 * interfaz nunca vuelve a leer `subscription.planId` suelto, que para una
 * cuenta morosa o una prueba vencida dice un plan que ya no rige.
 *
 * Una sola regla para la barra lateral, la franja, Suscripción y el panel.
 */
import { aFecha, derechoEfectivo, idDeSuscripcionDeStripe, normalizarEstadoStripe, type CuentaParaDerecho, type FechaCruda } from './derechoEfectivo';

const DIA_MS = 24 * 60 * 60 * 1000;

/** En los últimos días la prueba pasa a tono de aviso. */
export const DIAS_DE_AVISO = 7;

export type EstadoVisible =
    | 'admin'
    /** Se registró pero no verificó el correo: la prueba empieza al verificar. */
    | 'prueba-pendiente'
    | 'prueba'
    /** Eligió plan durante la prueba: Stripe en `trialing`, el primer cobro llega al vencer. */
    | 'pago-en-prueba'
    | 'pago'
    /** Falló el cobro: sigue con su plan durante la gracia. */
    | 'pago-en-gracia'
    /** Pidió cancelar: sigue con su plan hasta el fin del período. */
    | 'cancela-al-fin'
    | 'cortesia'
    | 'esencial';

export interface VistaDeCuenta {
    estado: EstadoVisible;
    /** El plan que rige (`prueba` y `esencial` incluidos). */
    planId: string;
    /** Días hasta `hasta`, redondeados hacia arriba; null si no tiene fin. */
    diasRestantes: number | null;
    /** Tono de aviso: prueba en sus últimos días, gracia por pago fallido. */
    enAviso: boolean;
    /** Cuándo llega el primer cobro (eligió plan durante la prueba). */
    primerCobro: Date | null;
    hasta: Date | null;
}

export interface CuentaParaVista extends CuentaParaDerecho {
    pruebaPendiente?: boolean | null;
}

export function diasHasta(hasta: Date | null, ahora: Date): number | null {
    if (!hasta) return null;
    return Math.max(0, Math.ceil((hasta.getTime() - ahora.getTime()) / DIA_MS));
}

export function vistaDeCuenta(cuenta: CuentaParaVista | null | undefined, ahora: Date): VistaDeCuenta {
    const d = derechoEfectivo(cuenta, ahora);
    const dias = diasHasta(d.hasta, ahora);
    const base = { planId: d.planId, diasRestantes: dias, enAviso: false, primerCobro: null as Date | null, hasta: d.hasta };

    switch (d.situacion) {
        case 'admin':
            return { ...base, estado: 'admin' };
        case 'cortesia':
            return { ...base, estado: 'cortesia' };
        case 'prueba':
            return { ...base, estado: 'prueba', enAviso: dias !== null && dias <= DIAS_DE_AVISO };
        case 'pago': {
            if (d.motivo === 'stripe-en-gracia') return { ...base, estado: 'pago-en-gracia', enAviso: true };
            if (d.motivo === 'cancelada-hasta-fin-de-periodo') return { ...base, estado: 'cancela-al-fin' };
            const sub = cuenta?.subscription;
            if (normalizarEstadoStripe(sub?.status) === 'trialing') {
                const cobro = aFecha(sub?.trialEnd) ?? d.hasta;
                return { ...base, estado: 'pago-en-prueba', primerCobro: cobro, diasRestantes: diasHasta(cobro, ahora) };
            }
            return { ...base, estado: 'pago' };
        }
        case 'esencial':
            // Recién registrado sin verificar: no es una cuenta caída, es una que no empezó.
            if (cuenta?.pruebaPendiente) return { ...base, estado: 'prueba-pendiente', diasRestantes: null };
            return { ...base, estado: 'esencial', diasRestantes: null };
    }
}

/**
 * La pantalla de bienvenida al acceso esencial se muestra UNA vez por cada
 * vez que la cuenta llega al esencial: si después paga y vuelve a caer, se
 * muestra de nuevo. Esta clave identifica la llegada; null si no está en el
 * esencial (o no empezó).
 */
export function claveDeLlegadaAlEsencial(cuenta: CuentaParaVista | null | undefined, ahora: Date): string | null {
    if (vistaDeCuenta(cuenta, ahora).estado !== 'esencial') return null;
    const fecha = (v: FechaCruda) => aFecha(v)?.toISOString().slice(0, 10) ?? 'sin-fecha';
    const idStripe = idDeSuscripcionDeStripe(cuenta?.subscription ?? null);
    if (idStripe) return `stripe:${idStripe}`;
    if (cuenta?.trial?.fin) return `prueba:${fecha(cuenta.trial.fin)}`;
    return 'esencial';
}
