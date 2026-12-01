/**
 * El alta de toda cuenta nueva (relanzamiento, fase 1 —
 * docs/FASE_RELANZAMIENTO_2026-12.md §4.5).
 *
 * Antes el navegador escribía el perfil Free y una regla fijaba su forma. La
 * prueba completa necesita fechas que el cliente no debe poder escribir, así
 * que el perfil lo crea el servidor:
 *   - 30 días de prueba completa (`trial.fin`), sin tarjeta (D4);
 *   - una prueba por correo: el hash del correo queda en `pruebas_usadas/`, y
 *     una cuenta borrada y vuelta a crear nace en el acceso esencial;
 *   - los baldes de la prueba (páginas y exégesis) en el balde del plan.
 *
 * Idempotente: si el perfil ya existe no hace nada. Por eso el login (correo
 * o Google) también la llama cuando no encuentra el perfil.
 */
import { createHash } from 'crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { appCheckCallableOptions } from '../config/appCheckOptions';
import { buildDefaultFeatureFlags } from './defaultFeatureFlags';
import { DIAS_DE_PRUEBA } from '../billing/derechoEfectivo';
import { LIMITES_DE_PRUEBA } from '../billing/planesDelRelanzamiento';
import { setPlanQuotaAdmin, setExegesisPlanQuotaAdmin } from '../library/processingBalance';

export interface CrearCuentaEnPruebaRequest {
    displayName?: string;
    locale?: string;
    /** El plan que eligió en precios (`/register?plan=pro`): se sugiere al final de la prueba. */
    planSugerido?: string;
}

export interface CrearCuentaEnPruebaResponse {
    creada: boolean;
    prueba: boolean;
    finDePrueba: string | null;
}

const PLANES_SUGERIBLES = ['basic', 'pro', 'team'];
const DIA_MS = 24 * 60 * 60 * 1000;

/** El correo tal como identifica a una persona: sin mayúsculas ni espacios. */
export function hashDeCorreo(email: string): string {
    return createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

/** El perfil con que nace una cuenta. Puro: la callable hace la E/S. */
export function perfilDeAlta(entrada: {
    email: string;
    displayName: string;
    photoURL: string | null;
    locale: string | undefined;
    planSugerido: string | undefined;
    conPrueba: boolean;
    ahora: Date;
}): Record<string, unknown> {
    const idioma = entrada.locale === 'en' ? 'en' : 'es';
    const nombre = entrada.displayName.trim().slice(0, 200);
    return {
        email: entrada.email,
        displayName: nombre,
        photoURL: entrada.photoURL,
        status: 'active',
        preferredLanguage: idioma,
        featureFlags: buildDefaultFeatureFlags(),
        metadata: { source: 'organic' },
        ...(PLANES_SUGERIBLES.includes(entrada.planSugerido ?? '') ? { planSugerido: entrada.planSugerido } : {}),
        ...(entrada.conPrueba
            ? {
                  trial: {
                      inicio: Timestamp.fromDate(entrada.ahora),
                      fin: Timestamp.fromDate(new Date(entrada.ahora.getTime() + DIAS_DE_PRUEBA * DIA_MS)),
                      nivel: 'pro',
                      origen: 'alta',
                  },
              }
            : {}),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
    };
}

export const crearCuentaEnPrueba = onCall<CrearCuentaEnPruebaRequest>(
    { ...appCheckCallableOptions() },
    async (request): Promise<CrearCuentaEnPruebaResponse> => {
        if (!request.auth) throw new HttpsError('unauthenticated', 'Sign-in required');
        const uid = request.auth.uid;
        const token = request.auth.token;
        const email = typeof token.email === 'string' ? token.email : '';
        if (!email) throw new HttpsError('failed-precondition', 'La cuenta no tiene correo');

        const datos = request.data ?? {};
        const displayName = String(datos.displayName ?? token.name ?? email.split('@')[0] ?? '').trim() || 'Pastor';
        const db = getFirestore();
        const userRef = db.collection('users').doc(uid);
        const usadaRef = db.collection('pruebas_usadas').doc(hashDeCorreo(email));
        const ahora = new Date();

        const resultado = await db.runTransaction(async (tx) => {
            const [perfil, usada] = await Promise.all([tx.get(userRef), tx.get(usadaRef)]);
            if (perfil.exists) {
                const fin = (perfil.get('trial.fin') as Timestamp | undefined)?.toDate() ?? null;
                return { creada: false, prueba: !!fin && fin > ahora, fin };
            }
            const conPrueba = !usada.exists;
            tx.set(userRef, perfilDeAlta({
                email, displayName,
                photoURL: typeof token.picture === 'string' ? token.picture : null,
                locale: datos.locale, planSugerido: datos.planSugerido, conPrueba, ahora,
            }));
            if (conPrueba) tx.set(usadaRef, { uid, creadaEn: FieldValue.serverTimestamp() });
            return { creada: true, prueba: conPrueba, fin: conPrueba ? new Date(ahora.getTime() + DIAS_DE_PRUEBA * DIA_MS) : null };
        });

        if (resultado.prueba) {
            // Los baldes de la prueba, en el balde del PLAN (no en paquete): al
            // bajar al esencial, `cerrarCuotasSinDerecho` los deja en cero.
            await setPlanQuotaAdmin(uid, 'standard', LIMITES_DE_PRUEBA.standardPagesPerMonth);
            await setPlanQuotaAdmin(uid, 'premium', LIMITES_DE_PRUEBA.premiumPagesPerMonth);
            await setExegesisPlanQuotaAdmin(uid, LIMITES_DE_PRUEBA.exegesisUsdPerMonth);
        }

        console.log(`[crearCuentaEnPrueba] ${uid.substring(0, 8)}… creada=${resultado.creada} prueba=${resultado.prueba}`);
        return { creada: resultado.creada, prueba: resultado.prueba, finDePrueba: resultado.fin?.toISOString() ?? null };
    },
);
