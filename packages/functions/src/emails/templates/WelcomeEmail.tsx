import { EmailLayout } from '../components/EmailLayout';
import { CtaButton, H2, H3, P } from '../components/EmailPrimitives';

type Locale = 'es' | 'en';

interface WelcomeEmailProps {
    name: string;
    locale: Locale;
    /** Free flow: verification link that unlocks the dashboard. */
    verifyEmailUrl?: string;
    /** Paid flow: one-time link to create the account password. */
    setPasswordUrl?: string;
    /** Paid flow only — shown when no verification gate is needed. */
    dashboardUrl?: string;
}

interface FeatureCopy {
    title: string;
    desc: string;
}

interface WelcomeCopy {
    subject: string;
    preview: string;
    greeting: (name: string) => string;
    intro: string;
    /** Sin verificación pendiente (Google): la prueba ya corre. */
    introActiva: string;
    pilaresHeading: string;
    pilares: FeatureCopy[];
    featuresHeading: string;
    features: FeatureCopy[];
    verifyHeading: string;
    verifyLead: string;
    verifyCta: string;
    passwordHeading: string;
    passwordLead: string;
    passwordCta: string;
    dashboardCta: string;
    fallbackName: string;
}

const COPY: Record<Locale, WelcomeCopy> = {
    es: {
        subject: 'Bienvenido a Preach: tu primer estudio en 20 minutos',
        preview: 'Así haces tu primer estudio.',
        greeting: (n) => `Bienvenido, ${n}`,
        intro:
            'Gracias por unirte a Preach. Confirma tu correo y empieza: abajo te muestro cómo hacer tu primer estudio.',
        introActiva: 'Gracias por unirte a Preach. Abajo te muestro cómo hacer tu primer estudio.',
        pilaresHeading: 'Lo que tienes en Preach',
        pilares: [
            { title: 'Tu biblioteca, consultable', desc: 'Sube tus comentarios y libros en PDF y pregúntales. Te responden con la cita y su página, para que la compruebes.' },
            { title: 'Estudios, series y sermones en orden', desc: 'Cada estudio queda guardado con sus fuentes; una serie ordena un libro entero, y cada sermón nace de su estudio.' },
            { title: 'Griego y hebreo, con método', desc: 'El Analizador y los tutores te llevan por la morfología y la estructura del texto original, para predicar con precisión.' },
        ],
        featuresHeading: 'Tu primer estudio, en 20 minutos',
        features: [
            { title: '1. Elige el pasaje', desc: 'El que vas a predicar este domingo es el mejor para empezar.' },
            { title: '2. Abre un estudio guiado', desc: 'Desde Sermones. Te lleva paso a paso: el texto, su contexto, las palabras clave y la idea central.' },
            { title: '3. Revisa cada cita', desc: 'Cuando el asistente cita un libro de tu biblioteca, un clic te muestra la página.' },
            { title: '4. Llega al sermón', desc: 'Al terminar tienes la base de tu sermón, lista para escribir y predicar.' },
        ],
        verifyHeading: 'Confirma tu correo',
        verifyLead: 'Es un solo clic:',
        verifyCta: 'Confirmar mi correo',
        passwordHeading: 'Crea tu contraseña',
        passwordLead: 'Para entrar la próxima vez, crea una contraseña:',
        passwordCta: 'Crear contraseña',
        dashboardCta: 'Empezar mi primer estudio',
        fallbackName: 'Predicador',
    },
    en: {
        subject: 'Welcome to Preach: your first study in 20 minutes',
        preview: 'Here’s how to do your first study.',
        greeting: (n) => `Welcome, ${n}`,
        intro:
            'Thanks for joining Preach. Confirm your email and get started: below I show you how to do your first study.',
        introActiva: 'Thanks for joining Preach. Below I show you how to do your first study.',
        pilaresHeading: 'What you have in Preach',
        pilares: [
            { title: 'Your library, searchable', desc: 'Upload your commentaries and books as PDFs and ask them questions. They answer with the quote and its page, so you can check it.' },
            { title: 'Studies, series and sermons in order', desc: 'Each study is saved with its sources; a series lays out a whole book, and each sermon grows out of its study.' },
            { title: 'Greek and Hebrew, with method', desc: 'The Analyzer and the tutors take you through the morphology and structure of the original text, so you preach with precision.' },
        ],
        featuresHeading: 'Your first study, in 20 minutes',
        features: [
            { title: '1. Pick the passage', desc: 'The one you’re preaching this Sunday is the best place to start.' },
            { title: '2. Open a guided study', desc: 'From Sermons. It takes you step by step: the text, its context, the key words and the main idea.' },
            { title: '3. Check every quote', desc: 'When the assistant quotes a book from your library, one click shows you the page.' },
            { title: '4. Reach the sermon', desc: 'When you finish, you have the foundation of your sermon, ready to write and preach.' },
        ],
        verifyHeading: 'Confirm your email',
        verifyLead: 'It’s one click:',
        verifyCta: 'Confirm my email',
        passwordHeading: 'Create your password',
        passwordLead: 'To sign in next time, create a password:',
        passwordCta: 'Create password',
        dashboardCta: 'Start my first study',
        fallbackName: 'Preacher',
    },
};

export function WelcomeEmail({
    name,
    locale,
    verifyEmailUrl,
    setPasswordUrl,
    dashboardUrl,
}: WelcomeEmailProps) {
    const c = COPY[locale];
    const firstName = name.split(' ')[0] || c.fallbackName;

    return (
        <EmailLayout title={c.subject} preview={c.preview} locale={locale}>
            <H2>{c.greeting(firstName)}</H2>
            <P>{verifyEmailUrl ? c.intro : c.introActiva}</P>

            {verifyEmailUrl && (
                <>
                    <H3>{c.verifyHeading}</H3>
                    <P>{c.verifyLead}</P>
                    <CtaButton href={verifyEmailUrl}>{c.verifyCta}</CtaButton>
                </>
            )}

            <H3>{c.pilaresHeading}</H3>
            {c.pilares.map((f) => (
                <P key={f.title}>
                    <strong>{f.title}</strong> — {f.desc}
                </P>
            ))}

            <H3>{c.featuresHeading}</H3>
            {c.features.map((f) => (
                <P key={f.title}>
                    <strong>{f.title}</strong> — {f.desc}
                </P>
            ))}

            {setPasswordUrl && (
                <>
                    <H3>{c.passwordHeading}</H3>
                    <P>{c.passwordLead}</P>
                    <CtaButton href={setPasswordUrl}>{c.passwordCta}</CtaButton>
                </>
            )}

            {!verifyEmailUrl && !setPasswordUrl && dashboardUrl && (
                <CtaButton href={dashboardUrl}>{c.dashboardCta}</CtaButton>
            )}
        </EmailLayout>
    );
}

export const getWelcomeEmailSubject = (locale: Locale = 'es') => COPY[locale].subject;
