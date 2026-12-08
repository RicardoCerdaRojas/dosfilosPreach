import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { writeAuditLog } from './auditLog';
import { appCheckCallableOptions } from '../config/appCheckOptions';
import { cancelarBorradoPendiente, reanudarCobro, trasLaCuenta } from './stripeDeLaCuenta';

/**
 * Cloud Function: Enable User
 *
 * Re-enables a previously disabled Firebase Auth account, removes the
 * disabled status from Firestore, cancels a pending deletion request, and
 * then resumes the billing that `disableUser` paused (`reanudarCobro`). If
 * Stripe fails the error says the account is enabled but billing is not
 * resumed (use without charge, never charge without use); repeating the
 * action finishes it.
 */
export const enableUser = onCall(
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
        throw new HttpsError('permission-denied', 'Only super admins can enable users');
    }

    const { userId } = request.data;
    if (!userId) {
        throw new HttpsError('invalid-argument', 'Target userId is required');
    }

    try {
        const userRef = db.collection('users').doc(userId);
        const userDoc = await userRef.get();

        if (!userDoc.exists) {
            throw new HttpsError('not-found', `User ${userId} not found`);
        }

        const userData = userDoc.data()!;

        // 1. La cuenta primero (Auth, borrado pendiente, Firestore): si Stripe
        //    falla después, queda uso sin cobro y no cobro sin uso.
        await admin.auth().updateUser(userId, { disabled: false });
        await cancelarBorradoPendiente(db, userId, callerUid);
        console.log(`Re-enabled Firebase Auth account for ${userId}`);
        await userRef.update({
            status: 'active',
            disabledAt: FieldValue.delete(),
            disabledBy: FieldValue.delete(),
            updatedAt: FieldValue.serverTimestamp(),
        });

        // 2. Después el cobro. Si falla, se informa y repetir lo termina.
        let reanudadas: string[] = [];
        let fallo: HttpsError | null = null;
        try {
            reanudadas = await reanudarCobro(userId, userData);
            if (reanudadas.length) console.log(`Resumed Stripe billing for ${userId}: ${reanudadas.join(', ')}`);
        } catch (err) {
            fallo = trasLaCuenta('La cuenta quedó rehabilitada', err);
        }

        console.log(`User ${userId} re-enabled by admin ${callerUid}`);
        writeAuditLog({
            actorUid: callerUid,
            actorEmail: callerDoc.data()?.email,
            action: 'user.enable',
            targetUid: userId,
            targetEmail: userData.email,
            details: { resumedSubscriptions: reanudadas, ...(fallo ? { stripeError: fallo.message } : {}) },
        });
        if (fallo) throw fallo;
        return { success: true, message: `User ${userId} has been re-enabled.` };

    } catch (error: any) {
        if (error instanceof HttpsError) throw error;
        console.error('Error enabling user:', error);
        throw new HttpsError('internal', error.message || 'Failed to enable user');
    }
});
