import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { stripe } from '../config/stripe';
import { writeAuditLog } from './auditLog';
import { appCheckCallableOptions } from '../config/appCheckOptions';

const TERMINADAS: ReadonlySet<string> = new Set(['canceled', 'incomplete_expired']);
const noExiste = (e: any) => e?.code === 'resource_missing' || e?.raw?.code === 'resource_missing';
const esId = (v: unknown, prefijo: string): v is string => typeof v === 'string' && v.startsWith(prefijo);

/**
 * Lo que la cuenta tiene guardado de Stripe, en todas sus formas: el cliente
 * en la raíz (checkout desde la app) y en `subscription.stripeCustomerId`
 * (registro con pago primero), y la suscripción en `subscription.id` o
 * `subscription.stripeSubscriptionId`. Pueden ser de clientes DISTINTOS: un
 * pack comprado después crea un cliente en la raíz aunque la suscripción viva
 * en el cliente anidado.
 */
export function stripeGuardadoDe(userData: Record<string, any> | undefined): { clientes: string[]; suscripciones: string[]; ignorados: string[] } {
    const sub = userData?.subscription ?? {};
    const clientes = [userData?.stripeCustomerId, sub.stripeCustomerId];
    // Cada campo por separado: un valor que no es un id de Stripe en uno no
    // tapa al id válido de otro.
    const suscripciones = [sub.id, sub.stripeSubscriptionId, userData?.stripeSubscriptionId];
    const ignorados = [...clientes.filter((c) => c != null && !esId(c, 'cus_')), ...suscripciones.filter((x) => x != null && !esId(x, 'sub_'))]
        .map((v) => String(v));
    return {
        clientes: [...new Set(clientes.filter((c): c is string => esId(c, 'cus_')))],
        suscripciones: [...new Set(suscripciones.filter((x): x is string => esId(x, 'sub_')))],
        ignorados,
    };
}

/**
 * Deja la cuenta sin nada que cobre en Stripe ANTES de borrar sus datos:
 * cancela la suscripción guardada (sea del cliente que sea) y borra los
 * clientes guardados. Sólo se tolera «no existe» (`resource_missing`): ante
 * cualquier otro error de Stripe se lanza y no se borra nada, para que el
 * admin reintente. Antes se seguía igual y, borrados Firestore y Auth, nadie
 * volvía a ver una suscripción que seguía cobrando (caso real: la cuenta de
 * prueba borrada el 2026-04-27 cobró cinco meses más).
 *
 * Se cancela la suscripción por su id en vez de borrar «el cliente de la
 * suscripción»: la cuenta de Stripe es compartida con otro producto, y así no
 * se toca nada que la cuenta no tenga guardado. Los clientes guardados sí se
 * borran enteros (como antes): Dos Filos crea los suyos y el otro producto los
 * suyos, por uid propio; no se comparten.
 */
export async function cerrarStripeDeLaCuenta(
    userData: Record<string, any> | undefined,
): Promise<{ clientesBorrados: string[]; suscripcionesCanceladas: string[] }> {
    const { clientes, suscripciones, ignorados } = stripeGuardadoDe(userData);
    if (ignorados.length) console.warn(`[deleteUser] valores de Stripe que no son ids y se ignoran: ${ignorados.join(', ')}`);
    const suscripcionesCanceladas: string[] = [];
    for (const suscripcion of suscripciones) {
        try {
            const actual = await stripe.subscriptions.retrieve(suscripcion);
            if (!TERMINADAS.has(actual.status)) {
                await stripe.subscriptions.cancel(suscripcion);
                suscripcionesCanceladas.push(suscripcion);
            }
        } catch (err) {
            if (!noExiste(err)) {
                console.error(`[deleteUser] no se pudo cancelar ${suscripcion}:`, err);
                throw new HttpsError('unavailable', 'Stripe no respondió al cancelar la suscripción; no se borró nada. Intenta de nuevo.');
            }
        }
    }
    const clientesBorrados: string[] = [];
    for (const cliente of clientes) {
        try {
            await stripe.customers.del(cliente);
            clientesBorrados.push(cliente);
        } catch (err) {
            if (!noExiste(err)) {
                console.error(`[deleteUser] no se pudo borrar el cliente ${cliente}:`, err);
                throw new HttpsError('unavailable', 'Stripe no respondió al borrar el cliente; no se borró nada. Intenta de nuevo.');
            }
        }
    }
    return { clientesBorrados, suscripcionesCanceladas };
}

export const deleteUser = onCall(
    { ...appCheckCallableOptions(), secrets: ['STRIPE_SECRET_KEY'] },
    async (request) => {
    // 1. Verify Authentication
    if (!request.auth) {
        throw new HttpsError('unauthenticated', 'User must be authenticated');
    }

    const callerUid = request.auth.uid;
    const db = admin.firestore();

    // 2. Verify Super Admin Role
    const callerRef = db.collection('users').doc(callerUid);
    const callerDoc = await callerRef.get();

    if (!callerDoc.exists || callerDoc.data()?.role !== 'super_admin') {
        throw new HttpsError('permission-denied', 'Only super admins can delete users');
    }

    const { userId } = request.data;
    if (!userId) {
        throw new HttpsError('invalid-argument', 'Target userId is required');
    }

    // Don't allow deleting yourself
    if (userId === callerUid) {
        throw new HttpsError('invalid-argument', 'Cannot delete your own admin account');
    }

    try {
        console.log(`Starting deletion process for user ${userId} by admin ${callerUid}`);

        // 3. Get User Data for Stripe ID
        const userRef = db.collection('users').doc(userId);
        const userDoc = await userRef.get();
        const userData = userDoc.data();

        // 4. Stripe primero: si falla, no se borra nada (ver cerrarStripeDeLaCuenta).
        const stripeCerrado = await cerrarStripeDeLaCuenta(userData);
        console.log(`Stripe cerrado para ${userId}: ${JSON.stringify(stripeCerrado)}`);

        // 5. Recursive Delete Subcollections (Sermons, Activity, etc.)
        // Using Firestore's recursive delete
        await db.recursiveDelete(userRef);
        console.log(`Recursively deleted Firestore document and subcollections for ${userId}`);

        // 6. Delete from Firebase Auth
        await admin.auth().deleteUser(userId);
        console.log(`Deleted Firebase Auth account for ${userId}`);

        writeAuditLog({
            actorUid: callerUid,
            actorEmail: callerDoc.data()?.email,
            action: 'user.delete',
            targetUid: userId,
            targetEmail: userData?.email,
            details: {
                hadStripeCustomer: stripeGuardadoDe(userData).clientes.length > 0,
                stripeCustomersDeleted: stripeCerrado.clientesBorrados,
                canceledSubscriptions: stripeCerrado.suscripcionesCanceladas,
                planId: userData?.subscription?.planId ?? null,
            },
        });

        return { success: true, message: `User ${userId} completely removed.` };

    } catch (error: any) {
        if (error instanceof HttpsError) throw error;
        console.error('Error deleting user:', error);
        throw new HttpsError('internal', error.message || 'Failed to delete user');
    }
});
