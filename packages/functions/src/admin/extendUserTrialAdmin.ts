import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { writeAuditLog } from './auditLog';
import { appCheckCallableOptions } from '../config/appCheckOptions';
import { abrirOAlargarPrueba } from './abrirPrueba';

export { sumarDias } from './abrirPrueba';

interface ExtendUserTrialAdminRequest {
    userId: string;
    days: number;
    reason: string;
}

/**
 * Cloud Function: Admin extends a user's trial period.
 *
 * Distinct from the user-self-service `extendTrial`:
 *   - Caller is super_admin acting on behalf of any user
 *   - No quota / one-time-use limit (admin discretion)
 *   - Requires a `reason` for the audit log
 *   - Updates BOTH Stripe (if there's an active subscription) AND Firestore
 *
 * Bounds: `days` must be 1..90 to prevent fat-fingered "9999 days" mistakes
 * that would create a permanent free-rider account.
 */
export const extendUserTrialAdmin = onCall<ExtendUserTrialAdminRequest>(
    { ...appCheckCallableOptions(), secrets: ['STRIPE_SECRET_KEY'] },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError('unauthenticated', 'User must be authenticated');
        }

        const callerUid = request.auth.uid;
        const db = admin.firestore();

        const callerDoc = await db.collection('users').doc(callerUid).get();
        if (!callerDoc.exists || callerDoc.data()?.role !== 'super_admin') {
            throw new HttpsError('permission-denied', 'Only super admins can extend trials');
        }

        const { userId, days, reason } = request.data ?? ({} as ExtendUserTrialAdminRequest);
        if (!userId || !reason?.trim()) {
            throw new HttpsError('invalid-argument', 'userId and reason are required');
        }
        if (!Number.isFinite(days) || days < 1 || days > 90) {
            throw new HttpsError('invalid-argument', 'days must be between 1 and 90');
        }

        const userRef = db.collection('users').doc(userId);
        const userDoc = await userRef.get();
        if (!userDoc.exists) {
            throw new HttpsError('not-found', `User ${userId} not found`);
        }
        const userData = userDoc.data()!;

        const { anterior: currentTrialEnd, nuevoFin: newTrialEnd } = await abrirOAlargarPrueba(userRef, userData, days, 'panel');

        writeAuditLog({
            actorUid: callerUid,
            actorEmail: callerDoc.data()?.email,
            action: 'user.extend_trial',
            targetUid: userId,
            targetEmail: userData.email,
            details: {
                days,
                previousTrialEnd: currentTrialEnd?.toISOString() ?? null,
                newTrialEnd: newTrialEnd.toISOString(),
                reason,
            },
        });

        return { success: true, newTrialEnd: newTrialEnd.toISOString() };
    },
);
