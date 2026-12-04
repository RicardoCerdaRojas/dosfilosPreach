import * as React from 'react';
import { Img } from '@react-email/components';
import { EmailLayout } from '../../components/EmailLayout';
import { CtaButton, H3, P } from '../../components/EmailPrimitives';
import { APP_URL } from '../../../config/urls';
import { IMAGENES_PUBLICADAS, type Locale } from '../ciclo/CorreoDelCiclo';

/**
 * El anuncio que acompaña al regalo del relanzamiento (fase 5, D5; borrador en
 * docs/FASE_RELANZAMIENTO_2026-12.md §8). Lo firma el fundador y las
 * respuestas le llegan a él. Es un AVISO de la cuenta (le cambió el acceso),
 * no una novedad: llega aunque haya desactivado las novedades.
 *
 * Nunca «IA» (D8). Las capturas son las de los correos del ciclo; el texto se
 * entiende sin ellas (Outlook las bloquea).
 */

export interface DatosDelAnuncio {
    nombre: string;
    locale: Locale;
    /** Fin del mes regalado, ya formateado en la zona del pastor. */
    fechaFin: string;
}

/** El enlace lleva su campaña: el embudo distingue a quien vuelve por el regalo. */
export const ENLACE_DEL_ANUNCIO = `${APP_URL}/dashboard?utm_source=correo&utm_medium=anuncio&utm_campaign=relanzamiento_regalo`;

interface Pilar {
    titulo: string;
    texto: string;
    imagen: { archivo: string; alt: string };
}

const TEXTOS: Record<Locale, {
    asunto: string;
    preview: string;
    inicio: (d: DatosDelAnuncio) => string[];
    pilaresTitulo: string;
    pilares: Pilar[];
    regalo: (d: DatosDelAnuncio) => string;
    cta: string;
    cierre: string;
    firma: string[];
}> = {
    es: {
        asunto: 'Preach cambió mucho. Te regalo un mes para verlo',
        preview: 'Un mes completo, sin tarjeta, para probarlo con el pasaje de este domingo.',
        inicio: (d) => [
            `Hola, ${d.nombre}:`,
            'Soy Ricardo Cerda, fundador de Preach. Desde que abriste tu cuenta, Preach cambió casi por completo. No para escribir más rápido, sino para ayudarte a ser más fiel al texto.',
        ],
        pilaresTitulo: 'Tres cosas que puedes probar hoy',
        pilares: [
            {
                titulo: 'Tu biblioteca responde, y cada cita se comprueba',
                texto: 'Le preguntas a tus libros y te contestan con la página impresa. Con un clic, el libro se abre en esa página.',
                imagen: { archivo: 'biblioteca', alt: 'Una respuesta de «Consultar» con cinco comentarios citados y la página de cada cita' },
            },
            {
                titulo: 'Tus estudios, series y sermones, en un solo lugar',
                texto: 'Cada sermón queda ordenado por año, con cada vez que lo predicaste, y cada serie muestra su avance pasaje por pasaje.',
                imagen: { archivo: 'organizacion', alt: 'La serie de Jonás: seis pasajes, cada uno con su estudio, su borrador y su sermón' },
            },
            {
                titulo: 'Griego y hebreo: de la palabra al argumento',
                texto: 'Cada palabra con su forma y la regla para reconocerla, cada cláusula en su línea y la función de cada palabra en el argumento. Lo que es lectura del asistente va siempre marcado. Desarrollado con metodología exegética de nivel seminario.',
                imagen: { archivo: 'analisis', alt: 'La ficha de וַיֵּלֶךְ en Rut 1:1: Qal wayyiqtol, verbo débil, verificado con OSHB, y la regla para reconocer la forma' },
            },
        ],
        regalo: (d) => `Te activé un mes completo, sin tarjeta, hasta el ${d.fechaFin}, para que lo pruebes con el pasaje que vas a predicar este domingo. Al terminar no se cobra nada.`,
        cta: 'Abrir Preach',
        cierre: 'Si algo no funciona como esperas, responde este correo. Lo leo yo.',
        firma: ['Un abrazo,', 'Ricardo Cerda'],
    },
    en: {
        asunto: 'Preach has changed a lot. Here’s a month to see it',
        preview: 'A full month, no card, to try it with this Sunday’s passage.',
        inicio: (d) => [
            `Hi ${d.nombre},`,
            'I’m Ricardo Cerda, founder of Preach. Since you opened your account, Preach has changed almost completely. Not to write faster, but to help you be more faithful to the text.',
        ],
        pilaresTitulo: 'Three things you can try today',
        pilares: [
            {
                titulo: 'Your library answers, and every citation can be checked',
                texto: 'Ask your books and they answer with the printed page. One click opens the book on that page.',
                imagen: { archivo: 'biblioteca', alt: 'A “Consult” answer citing five commentaries, each with its page' },
            },
            {
                titulo: 'Your studies, series and sermons, in one place',
                texto: 'Every sermon stays organized by year, with every time you preached it, and every series shows its progress passage by passage.',
                imagen: { archivo: 'organizacion', alt: 'The Jonah series: six passages, each with its study, draft and sermon' },
            },
            {
                titulo: 'Greek and Hebrew: from the word to the argument',
                texto: 'Every word with its form and the rule to recognize it, every clause on its own line and the role of each word in the argument. The assistant’s reading is always labeled. Built on seminary-level exegetical method.',
                imagen: { archivo: 'analisis', alt: 'The card for וַיֵּלֶךְ in Ruth 1:1: Qal wayyiqtol, weak verb, verified against OSHB, and the rule to recognize the form' },
            },
        ],
        regalo: (d) => `I’ve activated a full month for you, no card, until ${d.fechaFin}, so you can try it with the passage you’re preaching this Sunday. Nothing is charged when it ends.`,
        cta: 'Open Preach',
        cierre: 'If something doesn’t work as you expect, reply to this email. I read it myself.',
        firma: ['Blessings,', 'Ricardo Cerda'],
    },
};

export function asuntoDelAnuncio(locale: Locale): string {
    return TEXTOS[locale].asunto;
}

export function AnuncioDelRelanzamiento({ datos }: { datos: DatosDelAnuncio }) {
    const tx = TEXTOS[datos.locale];
    return (
        <EmailLayout title={tx.asunto} preview={tx.preview} locale={datos.locale}>
            {tx.inicio(datos).map((p, i) => <P key={`i${i}`}>{p}</P>)}

            <H3>{tx.pilaresTitulo}</H3>
            {tx.pilares.map((pilar) => (
                <React.Fragment key={pilar.imagen.archivo}>
                    <P><strong>{pilar.titulo}.</strong> {pilar.texto}</P>
                    {IMAGENES_PUBLICADAS.has(pilar.imagen.archivo) && (
                        <Img
                            src={`${APP_URL}/correo/${pilar.imagen.archivo}.png`}
                            alt={pilar.imagen.alt}
                            width="536"
                            style={{ width: '100%', maxWidth: '536px', height: 'auto', borderRadius: '8px', border: '1px solid #e2e8f0', margin: '4px 0 16px' }}
                        />
                    )}
                </React.Fragment>
            ))}

            <P>{tx.regalo(datos)}</P>
            <CtaButton href={ENLACE_DEL_ANUNCIO}>{tx.cta}</CtaButton>
            <P>{tx.cierre}</P>
            {tx.firma.map((linea) => <P key={linea}>{linea}</P>)}
        </EmailLayout>
    );
}
