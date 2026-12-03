/**
 * Lo que el acceso esencial pausa en el servidor (relanzamiento, fase 2 —
 * docs/FASE_RELANZAMIENTO_2026-12.md §4.2). Antes solo el chat de Tutores y
 * «Consultar» revisaban la situación: los pasos del sermón, la exégesis, las
 * series y el Analizador seguían llamando al modelo desde una cuenta en el
 * esencial (cambiar la etiqueta `feature` no debe saltar nada).
 *
 *   - Trabajo NUEVO con el asistente (sermón, exégesis, series): se pausa.
 *   - LECTURA del asistente (el Analizador; traducir una cita de su
 *     biblioteca): cuenta contra las 20 consultas del mes del esencial.
 *
 * Fuera del esencial no cambia nada: los planes se rigen por sus límites de
 * siempre. Y lo que se PAGÓ aparte se respeta: con saldo de un paquete de
 * exégesis, la exégesis sigue (el paquete no vence con el plan).
 */
import * as admin from 'firebase-admin';
import { HttpsError } from 'firebase-functions/v2/https';
import { derechoEfectivo } from '../billing/derechoEfectivo';
import { reservarConsulta } from '../library/consulta/cuotaDeConsultas';
import { ETIQUETAS_QUE_COBRAN } from '../exegesis/catalogoDeCobro';

export type UsoDelAsistente = 'trabajo-nuevo' | 'lectura';

const LECTURAS = new Set(['sermon.translateCitation']);
const PREFIJOS_DE_LECTURA = ['greekTutor.', 'hebrewTutor.'];

export function usoDe(feature: string): UsoDelAsistente {
    if (LECTURAS.has(feature) || PREFIJOS_DE_LECTURA.some((p) => feature.startsWith(p))) return 'lectura';
    return 'trabajo-nuevo';
}

/** Saldo de un paquete comprado aparte, que el acceso esencial no retiene. */
export function saldoDePaquete(cuenta: Record<string, unknown> | undefined, de: 'exegesis' | 'paginas'): number {
    const b = (cuenta?.processingBalance ?? {}) as Record<string, unknown>;
    const n = (k: string) => (typeof b[k] === 'number' ? (b[k] as number) : 0);
    return de === 'exegesis' ? n('packExegesisUsd') : n('packStandardPages') + n('packPremiumPages');
}

export const MENSAJE_PAUSADA = 'Elige un plan para volver a trabajar con el asistente.';

/**
 * Lanza si la cuenta está en el esencial y la función está pausada o sin
 * consultas. La lectura RESERVA su consulta aquí, en una transacción: la
 * consulta se cuenta aunque el modelo falle después (una consulta perdida es
 * mejor que dejar pasar llamadas en paralelo sin tope).
 */
export async function revisarPausaDelEsencial(uid: string, feature: string): Promise<void> {
    const cuenta = (await admin.firestore().collection('users').doc(uid).get()).data();
    if (derechoEfectivo(cuenta ?? null, new Date()).situacion !== 'esencial') return;
    // El paquete paga solo lo que cobra: las etiquetas que no cobran siguen pausadas.
    if (ETIQUETAS_QUE_COBRAN.has(feature) && saldoDePaquete(cuenta, 'exegesis') > 0) return;
    if (usoDe(feature) === 'trabajo-nuevo') {
        throw new HttpsError('failed-precondition', MENSAJE_PAUSADA, { code: 'funcion-pausada', feature });
    }
    const sinCuota = await reservarConsulta(uid);
    if (sinCuota) throw new HttpsError('resource-exhausted', sinCuota, { code: 'cuota-agotada', feature });
}
