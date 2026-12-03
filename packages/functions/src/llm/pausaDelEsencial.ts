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
 * siempre.
 */
import * as admin from 'firebase-admin';
import { HttpsError } from 'firebase-functions/v2/https';
import { derechoEfectivo } from '../billing/derechoEfectivo';
import { revisarCuota } from '../library/consulta/cuotaDeConsultas';

export type UsoDelAsistente = 'trabajo-nuevo' | 'lectura';

const LECTURAS = new Set(['sermon.translateCitation']);
const PREFIJOS_DE_LECTURA = ['greekTutor.', 'hebrewTutor.'];

export function usoDe(feature: string): UsoDelAsistente {
    if (LECTURAS.has(feature) || PREFIJOS_DE_LECTURA.some((p) => feature.startsWith(p))) return 'lectura';
    return 'trabajo-nuevo';
}

export const MENSAJE_PAUSADA = 'Elige un plan para volver a trabajar con el asistente.';

/**
 * Lanza si la cuenta está en el esencial y la función está pausada o sin
 * consultas. Devuelve si la llamada cuenta como consulta del mes.
 */
export async function revisarPausaDelEsencial(uid: string, feature: string): Promise<{ contarConsulta: boolean }> {
    const cuenta = (await admin.firestore().collection('users').doc(uid).get()).data();
    if (derechoEfectivo(cuenta ?? null, new Date()).situacion !== 'esencial') return { contarConsulta: false };
    if (usoDe(feature) === 'trabajo-nuevo') {
        throw new HttpsError('failed-precondition', MENSAJE_PAUSADA, { code: 'funcion-pausada', feature });
    }
    const sinCuota = await revisarCuota(uid);
    if (sinCuota) throw new HttpsError('resource-exhausted', sinCuota, { code: 'cuota-agotada', feature });
    return { contarConsulta: true };
}
