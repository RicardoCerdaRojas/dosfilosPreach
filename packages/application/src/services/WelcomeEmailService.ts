import { getFunctions, httpsCallable } from 'firebase/functions';

interface PreviewWelcomeEmailInput {
    flow: 'free' | 'paid' | 'google';
    locale: 'es' | 'en';
    name: string;
}

interface PreviewWelcomeEmailResult {
    flow: 'free' | 'paid' | 'google';
    locale: 'es' | 'en';
    subject: string;
    html: string;
}

export class WelcomeEmailService {
    /**
     * Renders the onboarding welcome email with sample inputs and
     * returns the compiled subject + HTML. Used by the super-admin
     * preview page so we can validate copy + design without sending
     * real emails. Server-side gate on `previewWelcomeEmail` enforces
     * the super-admin check.
     */
    async previewWelcomeEmail(input: PreviewWelcomeEmailInput): Promise<PreviewWelcomeEmailResult> {
        const functions = getFunctions();
        const callable = httpsCallable<PreviewWelcomeEmailInput, PreviewWelcomeEmailResult>(
            functions,
            'previewWelcomeEmail',
        );
        const result = await callable(input);
        return result.data;
    }

    /** Un correo del ciclo de la prueba (fase 3), con los textos y precios reales. */
    async previewCorreoDelCiclo(input: { clave: ClaveDeVistaPreviaDelCiclo; locale: 'es' | 'en'; name: string }): Promise<{ subject: string; from: string; html: string }> {
        const callable = httpsCallable<typeof input, { subject: string; from: string; html: string }>(getFunctions(), 'previewCorreoDelCiclo');
        return (await callable(input)).data;
    }
}

/** Las claves del ciclo de correos de la prueba (espejo de functions/src/emails/ciclo/calendario.ts). */
export type ClaveDelCicloDePrueba = 'dia2' | 'dia5' | 'dia7' | 'dia10' | 'faltan7' | 'manana' | 'esencial';

/** Lo que se puede previsualizar junto al ciclo: sus claves y el anuncio del regalo (fase 5). */
export type ClaveDeVistaPreviaDelCiclo = ClaveDelCicloDePrueba | 'anuncio';

export const welcomeEmailService = new WelcomeEmailService();
