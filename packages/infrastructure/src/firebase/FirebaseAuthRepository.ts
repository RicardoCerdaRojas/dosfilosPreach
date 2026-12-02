import {
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signOut as firebaseSignOut,
    updateProfile as firebaseUpdateProfile,
    sendPasswordResetEmail,
    signInWithPopup,
    GoogleAuthProvider,
    User as FirebaseUser,
    applyActionCode as firebaseApplyActionCode,
    verifyPasswordResetCode as firebaseVerifyPasswordResetCode,
    confirmPasswordReset as firebaseConfirmPasswordReset,
    checkActionCode as firebaseCheckActionCode,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { IAuthRepository } from '@dosfilos/domain';
import { UserEntity } from '@dosfilos/domain';
import { auth, db, functions } from '../config/firebase';

export class FirebaseAuthRepository implements IAuthRepository {
    async asegurarPerfil(datos: { displayName?: string; locale?: string; planSugerido?: string } = {}): Promise<{ creada: boolean }> {
        // Token fresco: tras verificar el correo, el viejo aún dice
        // `email_verified: false` y el servidor no daría la prueba.
        await auth.currentUser?.getIdToken(true);
        const r = await httpsCallable<typeof datos, { creada?: boolean }>(functions, 'crearCuentaEnPrueba')(datos);
        return { creada: r.data?.creada === true };
    }

    /** Si la sesión no tiene perfil (alta que no llegó a crearlo, o Google nuevo), lo crea. `true` si nació ahora. */
    private async asegurarPerfilSiFalta(uid: string, datos: { displayName?: string; locale?: string } = {}): Promise<boolean> {
        const perfil = await getDoc(doc(db, 'users', uid));
        if (perfil.exists()) return false;
        return (await this.asegurarPerfil(datos)).creada;
    }

    async signIn(email: string, password: string): Promise<UserEntity> {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        await this.asegurarPerfilSiFalta(userCredential.user.uid);

        // Track login
        this.trackLogin().catch(err => console.warn('[Auth] Failed to track login:', err));

        return this.mapFirebaseUserToEntity(userCredential.user);
    }

    async signInWithGoogle(locale?: string): Promise<{ user: UserEntity; cuentaNueva: boolean }> {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({
            prompt: 'select_account',
        });

        const userCredential = await signInWithPopup(auth, provider);
        const user = userCredential.user;

        // Desde el relanzamiento (fase 1) Google también REGISTRA: una cuenta de
        // Google sin perfil nace con la prueba completa (antes se borraba y se
        // mandaba a precios). El servidor crea el perfil; aquí solo se pide.
        const userRef = doc(db, 'users', user.uid);
        // El idioma que la app está mostrando: `useLanguageSync` va del perfil a
        // la pantalla, así que un perfil en otro idioma cambiaría la app.
        const cuentaNueva = await this.asegurarPerfilSiFalta(user.uid, {
            displayName: user.displayName ?? undefined,
            ...(locale ? { locale } : {}),
        });

        // Refresh profile metadata. Sin campos nulos: una cuenta de Google sin
        // nombre escribía `displayName: null` y la regla lo rechaza (string).
        await setDoc(
            userRef,
            {
                ...(user.email ? { email: user.email } : {}),
                ...(user.displayName ? { displayName: user.displayName } : {}),
                ...(user.photoURL ? { photoURL: user.photoURL } : {}),
                updatedAt: serverTimestamp(),
            },
            { merge: true }
        );

        this.trackLogin().catch(err => console.warn('[Auth] Failed to track login:', err));

        return { user: this.mapFirebaseUserToEntity(user), cuentaNueva };
    }

    /**
     * Direct email+password signup — used by the public Free signup flow.
     *
     * Paid users go through Stripe Checkout → webhook → completeRegistration
     * (server-side admin SDK). Free users skip Stripe entirely, so we create
     * the Auth account client-side and let the caller (AuthService.registerFree)
     * write the Firestore profile and trigger the welcome email.
     *
     * Returns the created UserEntity. Caller is responsible for writing the
     * `users/{uid}` doc — this method only handles Auth.
     */
    async signUpWithEmailPassword(
        email: string,
        password: string,
        displayName: string,
    ): Promise<UserEntity> {
        const credential = await createUserWithEmailAndPassword(auth, email, password);
        await firebaseUpdateProfile(credential.user, { displayName });
        // updateProfile mutates the in-memory user but `mapFirebaseUserToEntity`
        // reads the value at call time, so reload to be safe across SDK versions.
        await credential.user.reload();

        // The verification email is dispatched server-side by the
        // `sendWelcomeEmail` auth onCreate trigger, which embeds the branded
        // verify link inside the welcome email (Resend, not Firebase native).

        return this.mapFirebaseUserToEntity(credential.user);
    }

    /**
     * Resends the branded verification email to the currently signed-in user.
     * Routes through the `resendVerificationEmail` callable (Resend) instead
     * of Firebase's native `sendEmailVerification`, which has been failing
     * silently in this project.
     */
    async resendVerificationEmail(): Promise<void> {
        const user = auth.currentUser;
        if (!user) {
            throw new Error('No user is currently signed in');
        }
        if (user.emailVerified) {
            throw new Error('Email already verified');
        }
        const fn = httpsCallable(functions, 'resendVerificationEmail');
        await fn();
    }

    async signOut(): Promise<void> {
        await firebaseSignOut(auth);
    }

    async getCurrentUser(): Promise<UserEntity | null> {
        const user = auth.currentUser;
        if (!user) return null;

        return this.mapFirebaseUserToEntity(user);
    }

    async updateProfile(displayName: string, photoURL?: string): Promise<UserEntity> {
        const user = auth.currentUser;
        if (!user) {
            throw new Error('No user is currently signed in');
        }

        await firebaseUpdateProfile(user, { displayName, photoURL });

        // Update user document in Firestore
        await setDoc(
            doc(db, 'users', user.uid),
            {
                displayName,
                photoURL: photoURL ?? null,
                updatedAt: serverTimestamp(),
            },
            { merge: true }
        );

        return this.mapFirebaseUserToEntity(user);
    }

    async resetPassword(email: string): Promise<void> {
        await sendPasswordResetEmail(auth, email);
    }

    async applyActionCode(oobCode: string): Promise<void> {
        await firebaseApplyActionCode(auth, oobCode);
    }

    async verifyPasswordResetCode(oobCode: string): Promise<string> {
        return firebaseVerifyPasswordResetCode(auth, oobCode);
    }

    async confirmPasswordReset(oobCode: string, newPassword: string): Promise<void> {
        await firebaseConfirmPasswordReset(auth, oobCode, newPassword);
    }

    async checkActionCode(oobCode: string): Promise<void> {
        await firebaseCheckActionCode(auth, oobCode);
    }

    async reloadCurrentUser(): Promise<void> {
        if (auth.currentUser) {
            await auth.currentUser.reload();
        }
    }

    private mapFirebaseUserToEntity(firebaseUser: FirebaseUser): UserEntity {
        return UserEntity.create({
            id: firebaseUser.uid,
            email: firebaseUser.email!,
            displayName: firebaseUser.displayName,
            photoURL: firebaseUser.photoURL,
        });
    }

    /**
     * Track user login via Cloud Function
     * Non-blocking - errors are logged but don't affect authentication flow
     */
    private async trackLogin(): Promise<void> {
        try {
            const trackLoginFn = httpsCallable(functions, 'onUserLogin');
            await trackLoginFn();
        } catch (error) {
            // Silently fail - analytics shouldn't break auth flow
            console.error('[Auth] Analytics tracking error:', error);
        }
    }
}
