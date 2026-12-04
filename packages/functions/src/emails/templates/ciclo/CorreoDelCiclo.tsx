import * as React from 'react';
import { EmailLayout } from '../../components/EmailLayout';
import { Img } from '@react-email/components';
import { CtaButton, H2, H3, P } from '../../components/EmailPrimitives';
import { APP_URL } from '../../../config/urls';
import type { ClaveDelCiclo } from '../../ciclo/calendario';

/**
 * Los correos del ciclo de la prueba (fase 3, §6). Copia en español neutro con
 * «tú»; nunca «IA» (D8): «el asistente». Los textos del acceso esencial son los
 * mismos de la pantalla del día 30 (`navigation.json › bienvenidaEsencial`).
 */

export type Locale = 'es' | 'en';

export interface PrecioDePlan {
    nombre: string;
    mensual: number;
}

export interface DatosDelCorreo {
    nombre: string;
    locale: Locale;
    /** Fin de la prueba, ya formateado en la zona del pastor. */
    fechaFin: string;
    precios: PrecioDePlan[];
}

const RUTA_PLANES = '/dashboard/settings?tab=subscription';

interface Texto {
    asunto: string;
    preview: string;
    parrafos: (d: DatosDelCorreo) => React.ReactNode[];
    /** Sigue intacto / se pausa, como en la pantalla del día 30. */
    conListas?: boolean;
    conPrecios?: boolean;
    cta: { texto: string; ruta: string };
    /** Correo personal del fundador: sin encabezado, con firma. */
    firma?: string;
    /**
     * Captura de la función (`/correo/<archivo>.png` en la app). Solo se
     * muestra si está en `IMAGENES_PUBLICADAS`: un correo nunca lleva una
     * imagen rota. El texto tiene que bastar sin ella (Outlook las bloquea).
     */
    imagen?: { archivo: string; alt: string };
}

/**
 * Capturas ya subidas a `packages/web/public/correo/` (se publican con la app).
 * Al agregar una, se agrega su nombre aquí.
 */
// `idiomas` sigue publicada aunque ya no se use: los correos enviados la enlazan.
export const IMAGENES_PUBLICADAS: ReadonlySet<string> = new Set<string>(['biblioteca', 'organizacion', 'idiomas', 'analisis']);

const LISTAS: Record<Locale, { sigueTitulo: string; sigue: string[]; pausaTitulo: string; pausa: string[] }> = {
    es: {
        sigueTitulo: 'Sigue intacto',
        sigue: [
            'Tus sermones y trabajos: leer, editar, imprimir, exportar y predicar',
            'La Biblia y tus marcas',
            'Tus libros: visor, búsqueda y «Citar»',
            'El Analizador con su morfología y estructura',
        ],
        pausaTitulo: 'Se pausa',
        pausa: [
            'Estudios guiados y trabajos exegéticos nuevos',
            'Subir y leer libros nuevos',
            'Proyectos y series nuevas con estudio',
            'El asistente, más allá de 20 consultas al mes',
        ],
    },
    en: {
        sigueTitulo: 'Still yours',
        sigue: [
            'Your sermons and papers: read, edit, print, export and preach',
            'The Bible and your marks',
            'Your books: viewer, search and «Cite»',
            'The Analyzer with its morphology and structure',
        ],
        pausaTitulo: 'Paused',
        pausa: [
            'New guided studies and exegetical papers',
            'Uploading and reading new books',
            'New projects and series with study',
            'The assistant, beyond 20 queries a month',
        ],
    },
};

const TEXTOS: Record<ClaveDelCiclo, Record<Locale, Texto>> = {
    dia2: {
        es: {
            asunto: 'Tu biblioteca responde, y cada cita se comprueba',
            preview: 'Pregúntales a tus libros y ve la página exacta de cada cita.',
            parrafos: () => [
                'Los libros que subes a Preach no se quedan en un estante. En la Biblioteca, «Consultar» te deja hacerles una pregunta, por ejemplo: «¿Qué dicen mis comentarios sobre la fe sin obras en Santiago 2?».',
                'La respuesta sale de tus libros, y cada cita lleva la página impresa. Un clic abre el visor en esa página y lees el párrafo completo, tal como está en el papel. Una cita que no se puede comprobar no sirve en el púlpito.',
                'Para probarlo, sube en PDF un comentario que uses y hazle una pregunta sobre un pasaje que comente.',
            ],
            imagen: { archivo: 'biblioteca', alt: 'Una respuesta de «Consultar» sobre la oración por los enfermos, con cinco comentarios citados y la página de cada cita' },
            cta: { texto: 'Subir un libro', ruta: '/dashboard/library' },
        },
        en: {
            asunto: 'Your library answers, and every quote can be checked',
            preview: 'Ask your books a question and see the exact page of every quote.',
            parrafos: () => [
                'The books you upload to Preach don’t just sit on a shelf. In the Library, «Consult» lets you ask them a question, for example: «What do my commentaries say about faith without works in James 2?».',
                'The answer comes from your books, and every quote carries the printed page. One click opens the viewer on that page, and you read the whole paragraph as it stands on paper. A quote you can’t check is no use in the pulpit.',
                'To try it, upload a commentary you use as a PDF and ask it about a passage it covers.',
            ],
            imagen: { archivo: 'biblioteca', alt: 'A «Consult» answer about prayer for the sick, quoting five commentaries with the page of each quote' },
            cta: { texto: 'Upload a book', ruta: '/dashboard/library' },
        },
    },
    dia5: {
        es: {
            asunto: 'Tus estudios, series y sermones, en un solo lugar',
            preview: 'Del estudio del texto al sermón, sin perder nada en el camino.',
            parrafos: () => [
                'Preparar un sermón deja mucho trabajo: notas del texto, citas, ideas que no entraron. En Preach todo eso queda guardado y conectado.',
                'Cada estudio guarda su pasaje, sus pasos y sus fuentes. Una serie ordena un libro entero en pasajes para varios domingos, y cada sermón nace del estudio de su pasaje.',
                'Cuando vuelvas a predicar ese texto, tu estudio sigue ahí.',
            ],
            imagen: { archivo: 'organizacion', alt: 'La serie de Jonás: seis pasajes, cada uno con su estudio, su borrador y su sermón' },
            cta: { texto: 'Planificar una serie', ruta: '/dashboard/plans' },
        },
        en: {
            asunto: 'Your studies, series and sermons, in one place',
            preview: 'From studying the text to the sermon, without losing anything along the way.',
            parrafos: () => [
                'Preparing a sermon leaves a lot of work behind: notes on the text, quotes, ideas that didn’t make it in. In Preach all of it stays saved and connected.',
                'Each study keeps its passage, its steps and its sources. A series lays out a whole book in passages for several Sundays, and each sermon grows out of the study of its passage.',
                'When you preach that text again, your study is still there.',
            ],
            imagen: { archivo: 'organizacion', alt: 'The Jonah series: six passages, each with its study, its draft and its sermon' },
            cta: { texto: 'Plan a series', ruta: '/dashboard/plans' },
        },
    },
    dia7: {
        es: {
            asunto: 'Griego y hebreo, con método',
            preview: 'Mira qué dice el texto original antes de predicarlo.',
            parrafos: () => [
                'Muchos errores de un sermón empiezan en una palabra mal entendida. El Analizador te muestra el texto en griego o en hebreo palabra por palabra, y no se queda en la morfología: cada forma viene con la regla para reconocerla, cada cláusula va en su línea bajo la cláusula de la que depende, y cada palabra muestra su función en el argumento.',
                'Lo que dice el texto y lo que propone el asistente van siempre separados: la lectura del asistente va marcada, y lo discutible te lo deja a ti. Está desarrollado con metodología exegética de nivel seminario.',
                'Los tutores de griego y de hebreo te acompañan con ese mismo método. No necesitas dominar los idiomas para empezar: el estudio va a tu ritmo.',
            ],
            imagen: { archivo: 'analisis', alt: 'La ficha de וַיֵּלֶךְ en Rut 1:1: Qal wayyiqtol, verbo débil, verificado con OSHB, y la regla para reconocer la forma' },
            cta: { texto: 'Abrir el Analizador', ruta: '/dashboard/greek-tutor' },
        },
        en: {
            asunto: 'Greek and Hebrew, with method',
            preview: 'See what the original text says before you preach it.',
            parrafos: () => [
                'Many sermon mistakes start with a misunderstood word. The Analyzer shows you the text in Greek or Hebrew word by word, and it goes beyond morphology: each form comes with the rule to recognize it, each clause sits on its own line under the clause it depends on, and each word shows its role in the argument.',
                'What the text says and what the assistant suggests are always kept apart: the assistant’s reading is labeled, and what is debatable is left to you. It is built on seminary-level exegetical method.',
                'The Greek and Hebrew tutors walk you through that same method. You don’t need to master the languages to start: the study goes at your pace.',
            ],
            imagen: { archivo: 'analisis', alt: 'The card for וַיֵּלֶךְ in Ruth 1:1: Qal wayyiqtol, weak verb, verified against OSHB, and the rule to recognize the form' },
            cta: { texto: 'Open the Analyzer', ruta: '/dashboard/greek-tutor' },
        },
    },
    dia10: {
        es: {
            asunto: '¿Te ayudo a empezar?',
            preview: 'Un estudio sobre el pasaje de este domingo es el mejor comienzo.',
            parrafos: (d) => [
                `Hola, ${d.nombre}:`,
                'Soy Ricardo Cerda, fundador de Preach. Quizás todavía no encontraste el momento para tu primer estudio, y quería escribirte en persona.',
                'Lo más fácil es empezar con el pasaje que vas a predicar este domingo. El estudio guiado te lleva paso a paso: el texto, su contexto, las palabras clave y la idea central. Al terminar tienes la base de tu sermón.',
                'Si algo no se entendió o no funcionó como esperabas, responde este correo. Lo leo yo.',
            ],
            cta: { texto: 'Empezar un estudio', ruta: '/dashboard/sermons/generate?new=true' },
            firma: 'Un abrazo,\nRicardo Cerda',
        },
        en: {
            asunto: 'Can I help you get started?',
            preview: 'A study on this Sunday’s passage is the best way to begin.',
            parrafos: (d) => [
                `Hi ${d.nombre},`,
                'I’m Ricardo Cerda, founder of Preach. Maybe you haven’t found the moment for your first study yet, and I wanted to write to you personally.',
                'The easiest way is to start with the passage you’re preaching this Sunday. The guided study takes you step by step: the text, its context, the key words and the main idea. When you finish, you have the foundation of your sermon.',
                'If something wasn’t clear or didn’t work as you expected, reply to this email. I read it myself.',
            ],
            cta: { texto: 'Start a study', ruta: '/dashboard/sermons/generate?new=true' },
            firma: 'Blessings,\nRicardo Cerda',
        },
    },
    faltan7: {
        es: {
            asunto: 'Te quedan 7 días de prueba',
            preview: 'Qué pasa cuando termina, y qué no se pierde.',
            parrafos: (d) => [
                `Tu prueba termina el ${d.fechaFin}. Te escribo ahora para que no te tome por sorpresa.`,
                'No hay cobro automático: nunca te pedimos tarjeta. Si no eliges un plan, tu cuenta pasa al acceso esencial y todo lo que hiciste sigue ahí.',
            ],
            conListas: true,
            conPrecios: true,
            cta: { texto: 'Ver los planes', ruta: RUTA_PLANES },
        },
        en: {
            asunto: '7 days left in your trial',
            preview: 'What happens when it ends, and what you keep.',
            parrafos: (d) => [
                `Your trial ends on ${d.fechaFin}. I’m writing now so it doesn’t catch you by surprise.`,
                'There’s no automatic charge: we never asked for a card. If you don’t choose a plan, your account moves to essential access and everything you made stays there.',
            ],
            conListas: true,
            conPrecios: true,
            cta: { texto: 'See the plans', ruta: RUTA_PLANES },
        },
    },
    manana: {
        es: {
            asunto: 'Mañana termina tu prueba',
            preview: 'Tus sermones siguen contigo. Elige un plan si quieres seguir estudiando.',
            parrafos: (d) => [
                `Mañana, ${d.fechaFin}, termina tu prueba.`,
                'Si Preach te sirvió para preparar tus sermones, elige el plan que te quede bien y sigues sin interrupciones. Si no, no tienes que hacer nada: no se cobra nada y tu trabajo queda en tu cuenta, con acceso esencial.',
            ],
            conPrecios: true,
            cta: { texto: 'Elegir plan', ruta: RUTA_PLANES },
        },
        en: {
            asunto: 'Your trial ends tomorrow',
            preview: 'Your sermons stay with you. Choose a plan if you want to keep studying.',
            parrafos: (d) => [
                `Tomorrow, ${d.fechaFin}, your trial ends.`,
                'If Preach helped you prepare your sermons, choose the plan that fits and keep going without interruption. If not, you don’t have to do anything: nothing is charged and your work stays in your account, with essential access.',
            ],
            conPrecios: true,
            cta: { texto: 'Choose a plan', ruta: RUTA_PLANES },
        },
    },
    esencial: {
        es: {
            asunto: 'Tu cuenta pasó a acceso esencial',
            preview: 'Todo lo que hiciste sigue en tu cuenta.',
            parrafos: () => [
                'Terminó tu prueba. Todo lo que hiciste sigue en tu cuenta; lo que se pausa es el trabajo nuevo con el asistente.',
            ],
            conListas: true,
            conPrecios: true,
            cta: { texto: 'Elegir plan', ruta: RUTA_PLANES },
        },
        en: {
            asunto: 'Your account moved to essential access',
            preview: 'Everything you made stays in your account.',
            parrafos: () => [
                'Your trial has ended. Everything you made stays in your account; what pauses is new work with the assistant.',
            ],
            conListas: true,
            conPrecios: true,
            cta: { texto: 'Choose a plan', ruta: RUTA_PLANES },
        },
    },
};

const VOLVER: Record<Locale, string> = {
    es: 'Cuando elijas un plan, todo se reactiva al instante y tus estudios siguen donde los dejaste.',
    en: 'When you choose a plan, everything reactivates at once and your studies are right where you left them.',
};

const SALUDO: Record<Locale, (n: string) => string> = {
    es: (n) => `Hola, ${n}`,
    en: (n) => `Hi ${n}`,
};

export function formatoDePrecio(mensual: number, locale: Locale): string {
    const n = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-CL', {
        minimumFractionDigits: Number.isInteger(mensual) ? 0 : 2,
        maximumFractionDigits: 2,
    }).format(mensual);
    return `US$${n}`;
}

export function asuntoDelCiclo(clave: ClaveDelCiclo, locale: Locale): string {
    return TEXTOS[clave][locale].asunto;
}

/** El del día 10 lo firma el fundador y las respuestas le llegan a él. */
export function esCorreoDelFundador(clave: ClaveDelCiclo): boolean {
    return Boolean(TEXTOS[clave].es.firma);
}

export function CorreoDelCiclo({ clave, datos }: { clave: ClaveDelCiclo; datos: DatosDelCorreo }) {
    const { locale } = datos;
    const tx = TEXTOS[clave][locale];
    const listas = LISTAS[locale];
    const precios = [...datos.precios].sort((a, b) => a.mensual - b.mensual);

    return (
        <EmailLayout title={tx.asunto} preview={tx.preview} locale={locale}>
            {!tx.firma && <H2>{SALUDO[locale](datos.nombre)}</H2>}
            {tx.parrafos(datos).map((p, i) => <P key={i}>{p}</P>)}

            {tx.imagen && IMAGENES_PUBLICADAS.has(tx.imagen.archivo) && (
                <Img
                    src={`${APP_URL}/correo/${tx.imagen.archivo}.png`}
                    alt={tx.imagen.alt}
                    width="536"
                    style={{ width: '100%', maxWidth: '536px', height: 'auto', borderRadius: '8px', border: '1px solid #e2e8f0', margin: '8px 0 16px' }}
                />
            )}

            {tx.conListas && (
                <>
                    <H3>{listas.sigueTitulo}</H3>
                    {listas.sigue.map((s) => <P key={s}>✓ {s}</P>)}
                    <H3>{listas.pausaTitulo}</H3>
                    {listas.pausa.map((s) => <P key={s} muted>– {s}</P>)}
                    {clave === 'esencial' && <P>{VOLVER[locale]}</P>}
                </>
            )}

            {tx.conPrecios && precios.length > 0 && (
                <P>
                    {precios.map((p) => `${p.nombre} ${formatoDePrecio(p.mensual, locale)}`).join(' · ')}
                    {locale === 'en' ? ' per month' : ' al mes'}
                </P>
            )}

            <CtaButton href={`${APP_URL}${tx.cta.ruta}`}>{tx.cta.texto}</CtaButton>

            {tx.firma && tx.firma.split('\n').map((linea, i) => <P key={`f${i}`}>{linea}</P>)}
        </EmailLayout>
    );
}
