import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { writeAuditLog } from './auditLog';
import { appCheckCallableOptions } from '../config/appCheckOptions';
import { pausarCobro, stripeGuardadoDe, trasLaCuenta } from './stripeDeLaCuenta';

/**
 * Cloud Function: Disable User (Soft)
 *
 * Disables a Firebase Auth account and marks the Firestore user document
 * as disabled. The user's data (sermons, sessions, etc.) is preserved.
 * Reversible via enableUser.
 *
 * Then it pauses billing of every live Stripe subscription of the account
 * (`pausarCobro`, also trialing/past_due), so billing stops without
 * cancelling. Access is cut first so it never depends on Stripe; if Stripe
 * fails the error says the account is disabled but billing is not paused,
 * and repeating the action finishes it.
 */
export const disableUser = onCall(
    { ...appCheckCallableOptions(), secrets: ['STRIPE_SECRET_KEY'] },
    async (request) => {
    if (!request.auth) {
        throw new HttpsError('unauthenticated', 'User must be authenticated');
    }

    const callerUid = request.auth.uid;
    const db = admin.firestore();

    // Verify Super Admin Role
    const callerDoc = await db.collection('users').doc(callerUid).get();
    if (!callerDoc.exists || callerDoc.data()?.role !== 'super_admin') {
        throw new HttpsError('permission-denied', 'Only super admins can disable users');
    }

    const { userId } = request.data;
    if (!userId) {
        throw new HttpsError('invalid-argument', 'Target userId is required');
    }
    if (userId === callerUid) {
        throw new HttpsError('invalid-argument', 'Cannot disable your own admin account');
    }

    try {
        const userRef = db.collection('users').doc(userId);
        const userDoc = await userRef.get();

        if (!userDoc.exists) {
            throw new HttpsError('not-found', `User ${userId} not found`);
        }

        const userData = userDoc.data()!;

        // 1. La cuenta primero: cortar el acceso no depende de Stripe
        //    (ver admin/stripeDeLaCuenta).
        await admin.auth().updateUser(userId, { disabled: true });
        console.log(`Disabled Firebase Auth account for ${userId}`);
        await userRef.update({
            status: 'disabled',
            disabledAt: FieldValue.serverTimestamp(),
            disabledBy: callerUid,
            updatedAt: FieldValue.serverTimestamp(),
        });

        // 2. Después el cobro. Si falla, se informa y repetir lo termina.
        let pausadas: string[] = [];
        let fallo: HttpsError | null = null;
        try {
            pausadas = await pausarCobro(userId, userData);
            if (pausadas.length) console.log(`Paused Stripe billing for ${userId}: ${pausadas.join(', ')}`);
        } catch (err) {
            fallo = trasLaCuenta('La cuenta quedó deshabilitada', err);
        }

        console.log(`User ${userId} disabled by admin ${callerUid}`);
        writeAuditLog({
            actorUid: callerUid,
            actorEmail: callerDoc.data()?.email,
            action: 'user.disable',
            targetUid: userId,
            targetEmail: userData.email,
            details: {
                hadStripeCustomer: stripeGuardadoDe(userData).clientes.length > 0,
                pausedSubscriptions: pausadas,
                ...(fallo ? { stripeError: fallo.message } : {}),
            },
        });
        if (fallo) throw fallo;
        return { success: true, message: `User ${userId} has been disabled.` };

    } catch (error: any) {
        if (error instanceof HttpsError) throw error;
        console.error('Error disabling user:', error);
        throw new HttpsError('internal', error.message || 'Failed to disable user');
    }
});
