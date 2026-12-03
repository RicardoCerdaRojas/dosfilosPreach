import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    assertFails,
    assertSucceeds,
    initializeTestEnvironment,
    type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc, serverTimestamp, query, where } from 'firebase/firestore';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

/**
 * Reglas de `users/{uid}`.
 *
 * Hasta el 2026-10-16:
 *   - cualquier sesión leía y listaba todos los usuarios (correos, planes);
 *   - cada usuario podía escribirse `role: 'super_admin'`, el plan, el saldo
 *     de exégesis o los flags;
 *   - `isFunction()` dejaba a cualquier sesión con token personalizado
 *     (impersonación, recién registrados) escribir el rol de CUALQUIERA.
 *
 * Las escrituras de abajo replican las del cliente: login con Google y perfil
 * (FirebaseAuthRepository), confesión, testigos e idioma
 * (FirebaseUserProfileRepository) y el descuento de exégesis
 * (ProcessingBalanceService.consumeExegesis).
 */

const PROJECT_ID = 'demo-dosfilos-rules';
const PASTOR = 'pastor-uid';
const OTRO = 'otro-pastor-uid';
const ADMIN = 'super-admin-uid';
const CORREO = 'pastor@iglesia.org';
const RULES = fileURLToPath(new URL('../../firestore.rules', import.meta.url));
const DOMAIN_USER_TS = fileURLToPath(new URL('../../packages/domain/src/entities/User.ts', import.meta.url));

let env: RulesTestEnvironment;

beforeAll(async () => {
    env = await initializeTestEnvironment({
        projectId: PROJECT_ID,
        firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync(RULES, 'utf8') },
    });
});
afterAll(async () => { await env?.cleanup(); });
afterEach(async () => { await env.clearFirestore(); });

function flagsPorDefecto(): Record<string, true> {
    const bloque = /export const DEFAULT_FEATURE_FLAGS[^=]*=\s*\[([\s\S]*?)\];/.exec(readFileSync(DOMAIN_USER_TS, 'utf8'));
    if (!bloque) throw new Error('No se pudo leer DEFAULT_FEATURE_FLAGS del dominio');
    return Object.fromEntries([...bloque[1]!.matchAll(/'([a-z_]+)'/g)].map(m => [m[1]!, true]));
}

/** Lo que escribía el registro Free hasta la fase 1 del relanzamiento. */
function altaFree() {
    return {
        email: CORREO, displayName: 'Pastor', photoURL: null, status: 'active', preferredLanguage: 'es',
        subscription: { planId: 'free', status: 'active', stripePriceId: null, cancelAtPeriodEnd: false },
        metadata: { source: 'organic' }, featureFlags: flagsPorDefecto(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    };
}

const sesion = (uid: string, extra: Record<string, unknown> = {}) => env.authenticatedContext(uid, { email: CORREO, ...extra }).firestore();

async function sembrar() {
    await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(doc(db, 'users', ADMIN), { role: 'super_admin', email: 'admin@x.org' });
        await setDoc(doc(db, 'users', PASTOR), {
            email: CORREO, displayName: 'Pastor', status: 'active',
            subscription: { planId: 'pro', status: 'active' },
            processingBalance: { planExegesisUsd: 5, packExegesisUsd: 2, exegesisUsdAvailable: 7, exegesisSpentTotalUsd: 1 },
        });
        await setDoc(doc(db, 'users', OTRO), { email: 'otro@x.org', subscription: { planId: 'free', status: 'active' } });
    });
}

describe('users — leer', () => {
    it('el propio sí; otro no; listar no', async () => {
        await sembrar();
        const db = sesion(PASTOR);
        await assertSucceeds(getDoc(doc(db, 'users', PASTOR)));
        await assertFails(getDoc(doc(db, 'users', OTRO)));
        await assertFails(getDocs(collection(db, 'users')));
        await assertFails(getDocs(query(collection(db, 'users'), where('email', '==', 'otro@x.org'))));
    });

    it('el super admin lee y lista (panel de usuarios)', async () => {
        await sembrar();
        const db = env.authenticatedContext(ADMIN).firestore();
        await assertSucceeds(getDoc(doc(db, 'users', OTRO)));
        await assertSucceeds(getDocs(collection(db, 'users')));
        await assertSucceeds(getDoc(doc(db, 'users', OTRO, 'usage_counters', '2026-10')));
    });
});

describe('users — crear', () => {
    it('desde el relanzamiento (fase 1) el cliente no crea perfiles: lo hace `crearCuentaEnPrueba`', async () => {
        const db = sesion(PASTOR);
        const ref = doc(db, 'users', PASTOR);
        // Ni la cuenta Free que antes se aceptaba, ni con una prueba escrita a mano.
        await assertFails(setDoc(ref, altaFree()));
        await assertFails(setDoc(ref, { ...altaFree(), trial: { fin: new Date('2099-01-01') } }));
        await assertFails(setDoc(doc(db, 'users', OTRO), altaFree()));
    });
});

describe('users — actualizar', () => {
    it('perfil, idioma, confesión y login con Google pasan', async () => {
        await sembrar();
        const ref = doc(sesion(PASTOR), 'users', PASTOR);
        await assertSucceeds(setDoc(ref, { displayName: 'Nuevo', photoURL: null, updatedAt: serverTimestamp() }, { merge: true }));
        await assertSucceeds(setDoc(ref, { preferredLanguage: 'en', updatedAt: serverTimestamp() }, { merge: true }));
        await assertSucceeds(setDoc(ref, { declaredConfession: 'westminster', confessionVisibility: 'public', confessionAffirmedAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true }));
        await assertSucceeds(setDoc(ref, { useConfessionalWitnesses: true, updatedAt: serverTimestamp() }, { merge: true }));
        await assertSucceeds(setDoc(ref, { email: CORREO, displayName: 'Pastor', photoURL: 'https://x', updatedAt: serverTimestamp() }, { merge: true }));
    });

    it('fase 1 del relanzamiento: el saldo lo escribe solo el servidor; ni bajarlo ni subirlo desde el cliente', async () => {
        await sembrar();
        const ref = doc(sesion(PASTOR), 'users', PASTOR);
        // El descuento que hasta el 2026-12 se toleraba para pestañas viejas.
        await assertFails(updateDoc(ref, {
            'processingBalance.planExegesisUsd': 4.5, 'processingBalance.packExegesisUsd': 2,
            'processingBalance.exegesisUsdAvailable': 6.5, 'processingBalance.exegesisSpentTotalUsd': 1.5,
            'processingBalance.updatedAt': serverTimestamp(),
        }));
        await assertFails(updateDoc(ref, { 'processingBalance.planExegesisUsd': 999, 'processingBalance.exegesisUsdAvailable': 1001 }));
        await assertFails(updateDoc(ref, { 'processingBalance.planPagesAvailable': 5000 }));
        await assertFails(updateDoc(ref, { trial: { fin: new Date('2099-01-01') } }));
        await assertFails(updateDoc(ref, { 'trial.fin': new Date('2099-01-01') }));
    });

    it('fechas y nombre con su tipo', async () => {
        await sembrar();
        const ref = doc(sesion(PASTOR), 'users', PASTOR);
        await assertFails(updateDoc(ref, { updatedAt: { falso: true } }));
        await assertFails(updateDoc(ref, { displayName: 'x'.repeat(201) }));
    });

    it('nadie se da rol, plan, Stripe, flags, estado ni analítica', async () => {
        await sembrar();
        const ref = doc(sesion(PASTOR), 'users', PASTOR);
        for (const cambio of [
            { role: 'super_admin' },
            { subscription: { planId: 'team', status: 'active' } },
            { 'subscription.planId': 'team' },
            { stripeCustomerId: 'cus_x' },
            { featureFlags: { modo_experto: true } },
            { status: 'suspended' },
            { analytics: { loginCount: 1 } },
            { email: 'otro@x.org' },
        ]) {
            await assertFails(updateDoc(ref, cambio));
        }
    });

    it('REGRESIÓN isFunction(): una sesión con token personalizado no escribe el rol de otro', async () => {
        await sembrar();
        const db = env.authenticatedContext(PASTOR, { email: CORREO, firebase: { sign_in_provider: 'custom' } }).firestore();
        await assertFails(updateDoc(doc(db, 'users', OTRO), { role: 'super_admin' }));
        await assertFails(updateDoc(doc(db, 'users', PASTOR), { role: 'super_admin', updatedAt: serverTimestamp() }));
        await assertFails(setDoc(doc(db, 'users', OTRO, 'usage_counters', '2026-10'), { pages: 0 }));
    });

    it('no se toca a otro usuario ni se borra la cuenta desde el cliente', async () => {
        await sembrar();
        const db = sesion(PASTOR);
        await assertFails(updateDoc(doc(db, 'users', OTRO), { displayName: 'pisado' }));
        await assertFails(deleteDoc(doc(db, 'users', PASTOR)));
    });
});

describe('users — cobro de exégesis en el servidor', () => {
    it('las reservas y la métrica de la sombra no las lee ni escribe el cliente', async () => {
        await sembrar();
        const db = sesion(PASTOR);
        await assertFails(getDoc(doc(db, 'users', PASTOR, 'exegesis_reservas', 'r1')));
        await assertFails(setDoc(doc(db, 'users', PASTOR, 'exegesis_reservas', 'r1'), { estado: 'abierta', costoUsd: 0 }));
        await assertFails(getDoc(doc(db, 'metricas_cobro_exegesis', '2026-10-17')));
        await assertSucceeds(getDoc(doc(env.authenticatedContext(ADMIN).firestore(), 'metricas_cobro_exegesis', '2026-10-17')));
    });
});

describe('users — correos (fase 3 del relanzamiento)', () => {
    it('los reclamos del ciclo los escribe solo el servidor; el pastor no los lee ni los borra', async () => {
        await sembrar();
        await env.withSecurityRulesDisabled(async (ctx) => {
            await setDoc(doc(ctx.firestore(), 'users', PASTOR, 'correosDelCiclo', 'faltan7_2026-12-01'), { estado: 'enviado' });
        });
        const db = sesion(PASTOR);
        await assertFails(getDoc(doc(db, 'users', PASTOR, 'correosDelCiclo', 'faltan7_2026-12-01')));
        await assertFails(deleteDoc(doc(db, 'users', PASTOR, 'correosDelCiclo', 'faltan7_2026-12-01')));
        await assertFails(setDoc(doc(db, 'users', PASTOR, 'correosDelCiclo', 'manana_2026-12-01'), { estado: 'enviado' }));
        await assertSucceeds(getDoc(doc(env.authenticatedContext(ADMIN).firestore(), 'users', PASTOR, 'correosDelCiclo', 'faltan7_2026-12-01')));
    });

    it('la zona horaria se guarda en los avisos de la cuenta, del propio pastor', async () => {
        await sembrar();
        await assertSucceeds(setDoc(doc(sesion(PASTOR), 'users', PASTOR, 'settings', 'avisosDeCuenta'), { zonaHoraria: 'America/Santiago' }, { merge: true }));
        await assertFails(setDoc(doc(sesion(OTRO), 'users', PASTOR, 'settings', 'avisosDeCuenta'), { zonaHoraria: 'UTC' }, { merge: true }));
    });

    it('las preferencias de correo no las toca ningún cliente, ni el super admin', async () => {
        await sembrar();
        await assertFails(getDoc(doc(sesion(PASTOR), 'preferenciasDeCorreo', 'abc')));
        await assertFails(setDoc(doc(sesion(PASTOR), 'preferenciasDeCorreo', 'abc'), { novedades: true }));
        await assertFails(setDoc(doc(env.authenticatedContext(ADMIN).firestore(), 'preferenciasDeCorreo', 'abc'), { novedades: false }));
        await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'preferenciasDeCorreo', 'abc')));
    });

    it('los reclamos del regalo del relanzamiento no los toca ningún cliente, ni el super admin', async () => {
        await sembrar();
        await assertFails(getDoc(doc(sesion(PASTOR), 'regalosDelRelanzamiento', 'u1')));
        await assertFails(setDoc(doc(sesion(PASTOR), 'regalosDelRelanzamiento', 'u1'), { estado: 'regalado' }));
        await assertFails(setDoc(doc(env.authenticatedContext(ADMIN).firestore(), 'regalosDelRelanzamiento', 'u1'), { estado: 'regalado' }));
        await assertFails(getDoc(doc(env.authenticatedContext(ADMIN).firestore(), 'regalosDelRelanzamiento', 'u1')));
    });
});
