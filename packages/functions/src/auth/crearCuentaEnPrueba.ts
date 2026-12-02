/**
 * El alta de toda cuenta nueva (relanzamiento, fase 1 —
 * docs/FASE_RELANZAMIENTO_2026-12.md §4.5).
 *
 * Antes el navegador escribía el perfil Free y una regla fijaba su forma. La
 * prueba completa necesita fechas que el cliente no debe poder escribir, así
 * que el perfil lo crea el servidor:
 *   - 30 días de prueba completa (`trial.fin`), sin tarjeta (D4), DESDE QUE
 *     EL CORREO ESTÁ VERIFICADO: sin verificar, el perfil nace con
 *     `pruebaPendiente` y la prueba se da en la llamada siguiente a la
 *     verificación (la hace la página de verificación);
 *   - una prueba por correo: el hash del correo NORMALIZADO queda en
 *     `pruebas_usadas/` (sin el uid); una cuenta borrada y vuelta a crear, o
 *     `ana+1@gmail.com` después de `ana@gmail.com`, no recibe otra;
 *   - los baldes de la prueba (páginas y exégesis) en el balde del plan,
 *     escritos en la MISMA transacción que la prueba: se dan una sola vez.
 *
 * Idempotente: con el perfil ya creado y la prueba ya dada, no hace nada. Por
 * eso el login (correo o Google) también la llama cuando falta el perfil.
 */
import { createHash } from 'crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { appCheckCallableOptions } from '../config/appCheckOptions';
import { buildDefaultFeatureFlags } from './defaultFeatureFlags';
import { DIAS_DE_PRUEBA } from '../billing/derechoEfectivo';
import { LIMITES_DE_PRUEBA } from '../billing/planesDelRelanzamiento';
import { registrarEventoDelServidor } from '../analytics/eventoDelServidor';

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
const DOMINIOS_GMAIL = ['gmail.com', 'googlemail.com'];

/**
 * El correo tal como identifica a una persona: sin mayúsculas ni espacios,
 * sin `+etiqueta`, y en Gmail sin puntos y con un solo dominio (Gmail entrega
 * `a.na+x@googlemail.com` en el mismo buzón que `ana@gmail.com`).
 */
export function normalizarCorreo(email: string): string {
    const limpio = email.trim().toLowerCase();
    const arroba = limpio.lastIndexOf('@');
    if (arroba < 1) return limpio;
    let local = limpio.slice(0, arroba).split('+')[0] ?? '';
    let dominio = limpio.slice(arroba + 1);
    if (DOMINIOS_GMAIL.includes(dominio)) {
        local = local.replace(/\./g, '');
        dominio = 'gmail.com';
    }
    return `${local}@${dominio}`;
}

export function hashDeCorreo(email: string): string {
    return createHash('sha256').update(normalizarCorreo(email)).digest('hex');
}

/** La prueba y sus baldes, como campos del perfil. Puro. */
export function camposDePrueba(ahora: Date, origen: string): Record<string, unknown> {
    const fin = new Date(ahora.getTime() + DIAS_DE_PRUEBA * DIA_MS);
    const std = LIMITES_DE_PRUEBA.standardPagesPerMonth;
    const prem = LIMITES_DE_PRUEBA.premiumPagesPerMonth;
    const exeg = LIMITES_DE_PRUEBA.exegesisUsdPerMonth;
    return {
        trial: { inicio: Timestamp.fromDate(ahora), fin: Timestamp.fromDate(fin), nivel: 'pro', origen },
        // Baldes del PLAN (no paquete): al bajar al esencial, `cerrarCuotasSinDerecho` los deja en cero.
        processingBalance: {
            planStandardPages: std, planPremiumPages: prem,
            packStandardPages: 0, packPremiumPages: 0,
            standardPagesAvailable: std, premiumPagesAvailable: prem,
            standardSpentTotal: 0, premiumSpentTotal: 0,
            planExegesisUsd: exeg, packExegesisUsd: 0, exegesisUsdAvailable: exeg,
            exegesisSpentTotalUsd: 0, exegesisPlanPeriodo: ahora.getTime(),
        },
    };
}

/** El perfil con que nace una cuenta, sin la prueba. Puro: la callable hace la E/S. */
export function perfilDeAlta(entrada: {
    email: string;
    displayName: string;
    photoURL: string | null;
    locale: string | undefined;
    planSugerido: string | undefined;
}): Record<string, unknown> {
    return {
        email: entrada.email,
        displayName: entrada.displayName.trim().slice(0, 200),
        photoURL: entrada.photoURL,
        status: 'active',
        preferredLanguage: entrada.locale === 'en' ? 'en' : 'es',
        featureFlags: buildDefaultFeatureFlags(),
        metadata: { source: 'organic' },
        ...(PLANES_SUGERIBLES.includes(entrada.planSugerido ?? '') ? { planSugerido: entrada.planSugerido } : {}),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
    };
}

export const crearCuentaEnPrueba = onCall<CrearCuentaEnPruebaRequest>(
    { ...appCheckCallableOptions(), secrets: ['META_CAPI_ACCESS_TOKEN'] },
    async (request): Promise<CrearCuentaEnPruebaResponse> => {
        if (!request.auth) throw new HttpsError('unauthenticated', 'Sign-in required');
        const uid = request.auth.uid;
        const token = request.auth.token;
        const email = typeof token.email === 'string' ? token.email : '';
        if (!email) throw new HttpsError('failed-precondition', 'La cuenta no tiene correo');
        const verificado = token.email_verified === true;

        const datos = request.data ?? {};
        const displayName = String(datos.displayName ?? token.name ?? email.split('@')[0] ?? '').trim() || 'Pastor';
        const db = getFirestore();
        const userRef = db.collection('users').doc(uid);
        const usadaRef = db.collection('pruebas_usadas').doc(hashDeCorreo(email));
        const ahora = new Date();
        const finNuevo = new Date(ahora.getTime() + DIAS_DE_PRUEBA * DIA_MS);

        const resultado = await db.runTransaction(async (tx) => {
            const [perfil, usada] = await Promise.all([tx.get(userRef), tx.get(usadaRef)]);
            const darPrueba = verificado && !usada.exists;

            if (perfil.exists) {
                // Solo un perfil que nació esperando la verificación recibe la
                // prueba después. Una cuenta vieja que llame a esto no se la
                // regala (eso es `extendUserTrialAdmin`).
                if (perfil.get('pruebaPendiente') === true && verificado) {
                    tx.update(userRef, {
                        ...(darPrueba ? camposDePrueba(ahora, 'alta') : {}),
                        pruebaPendiente: FieldValue.delete(),
                        updatedAt: FieldValue.serverTimestamp(),
                    });
                    if (darPrueba) tx.set(usadaRef, { creadaEn: FieldValue.serverTimestamp() });
                    return { creada: false, prueba: darPrueba, pruebaNueva: darPrueba, fin: darPrueba ? finNuevo : null };
                }
                const fin = (perfil.get('trial.fin') as Timestamp | undefined)?.toDate() ?? null;
                return { creada: false, prueba: !!fin && fin > ahora, pruebaNueva: false, fin };
            }

            tx.set(userRef, {
                ...perfilDeAlta({
                    email, displayName,
                    photoURL: typeof token.picture === 'string' ? token.picture : null,
                    locale: datos.locale, planSugerido: datos.planSugerido,
                }),
                // Sin verificar: la prueba espera. Con el correo ya usado: esencial.
                ...(darPrueba ? camposDePrueba(ahora, 'alta') : verificado ? {} : { pruebaPendiente: true }),
            });
            // Sin el uid: el registro sobrevive al borrado de la cuenta (para que
            // no haya otra prueba) y no debe apuntar a nadie.
            if (darPrueba) tx.set(usadaRef, { creadaEn: FieldValue.serverTimestamp() });
            return { creada: true, prueba: darPrueba, pruebaNueva: darPrueba, fin: darPrueba ? finNuevo : null };
        });

        // Hitos del embudo (fase 4): el alta y la prueba, con id estable.
        const metodo = token.firebase?.sign_in_provider === 'google.com' ? 'google' : 'correo';
        const pedido = request.rawRequest?.headers ?? {};
        const ip = String(pedido['x-forwarded-for'] ?? '').split(',')[0]?.trim() || null;
        const userAgent = typeof pedido['user-agent'] === 'string' ? pedido['user-agent'] : null;
        if (resultado.creada) {
            await registrarEventoDelServidor({ eventId: `alta_${uid}`, eventName: 'register_completed', userId: uid, email, ip, userAgent, props: { metodo, verificado } });
        }
        if (resultado.pruebaNueva) {
            await registrarEventoDelServidor({ eventId: `prueba_${uid}`, eventName: 'trial_started', userId: uid, email, ip, userAgent, props: { metodo } });
        }

        console.log(`[crearCuentaEnPrueba] ${uid.substring(0, 8)}… creada=${resultado.creada} prueba=${resultado.prueba} verificado=${verificado}`);
        return { creada: resultado.creada, prueba: resultado.prueba, finDePrueba: resultado.fin?.toISOString() ?? null };
    },
);
