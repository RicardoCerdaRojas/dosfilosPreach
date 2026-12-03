import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../config/firebase';

/**
 * Qué avisos de la cuenta ya vio el pastor (relanzamiento, fase 2): la
 * bienvenida al acceso esencial se muestra UNA vez por cada llegada, en
 * cualquier dispositivo. Vive en `users/{uid}/settings/avisosDeCuenta`
 * (owner-scoped por reglas), mismo patrón que `FirebaseEstudioTipoUsageRepository`.
 */
export class FirebaseAvisosDeCuentaRepository {
    private getRef(userId: string) {
        return doc(db, 'users', userId, 'settings', 'avisosDeCuenta');
    }

    /** La clave de la última llegada al esencial cuya bienvenida vio. */
    async bienvenidaEsencialVista(userId: string): Promise<string | null> {
        const snap = await getDoc(this.getRef(userId));
        const v = snap.exists() ? snap.data().bienvenidaEsencial : null;
        return typeof v === 'string' ? v : null;
    }

    async marcarBienvenidaEsencial(userId: string, clave: string): Promise<void> {
        await setDoc(this.getRef(userId), { bienvenidaEsencial: clave, updatedAt: serverTimestamp() }, { merge: true });
    }

    /**
     * La zona horaria del navegador (fase 3): el ciclo de correos de la prueba
     * sale a las 9:00 en la hora del pastor. La lee `sendNurtureEmails`.
     */
    async zonaHoraria(userId: string): Promise<string | null> {
        const snap = await getDoc(this.getRef(userId));
        const v = snap.exists() ? snap.data().zonaHoraria : null;
        return typeof v === 'string' ? v : null;
    }

    async guardarZonaHoraria(userId: string, zona: string): Promise<void> {
        await setDoc(this.getRef(userId), { zonaHoraria: zona, updatedAt: serverTimestamp() }, { merge: true });
    }
}
