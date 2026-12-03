import { onSchedule } from 'firebase-functions/v2/scheduler';
import * as admin from 'firebase-admin';
import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import { render } from '@react-email/render';
import { enviarCorreo } from './enviarCorreo';
import { cercaDeUnCorreo, correosDebidos, claveCompleta, zonaValida, ES_AVISO, type ClaveDelCiclo } from './ciclo/calendario';
import { CorreoDelCiclo, asuntoDelCiclo, esCorreoDelFundador, type Locale } from './templates/ciclo/CorreoDelCiclo';
import { REMITENTE_DEL_FUNDADOR, fechaLarga, leerPrecios, preciosEn, primerNombre } from './ciclo/datosDelCiclo';

export { REMITENTE_DEL_FUNDADOR };
import { derechoEfectivo } from '../billing/derechoEfectivo';

/**
 * EL CICLO DE LA PRUEBA (relanzamiento, fase 3 — §6). Reemplaza la tanda
 * diaria de antes, que:
 *   - corría a las 10:00 UTC para todos (sin zona horaria);
 *   - prometía un cobro automático en los avisos de fin de prueba
 *     (`trialEnding5d`/`trialEnding1d`) y buscaba `free` el día 14;
 *   - contaba los días desde `createdAt`, no desde la prueba.
 *
 * Se conserva el NOMBRE de la función (`sendNurtureEmails`) para que el
 * despliegue la actualice en lugar de borrar una y crear otra (borrar exige
 * `--force`, y CI no lo pasa).
 *
 * Corre cada hora: cada pastor recibe su correo a las 9:00 de SU zona
 * (`users/{uid}/settings/avisosDeCuenta.zonaHoraria`, la guarda el navegador).
 * Idempotente: antes de enviar RECLAMA `users/{uid}/correosDelCiclo/{clave}`
 * con `create()`; si dos corridas se cruzan, solo una envía. Si el envío falla,
 * borra el reclamo y la corrida siguiente reintenta (dentro de la ventana).
 */

const db = () => admin.firestore();

function aFecha(v: unknown): Date | null {
    if (v instanceof Timestamp) return v.toDate();
    if (v instanceof Date) return v;
    return null;
}

/** ¿Empezó algún estudio o trabajo? El correo del día 10 es para quien no. */
export async function hizoUnEstudio(uid: string): Promise<boolean> {
    const [sermones, trabajos] = await Promise.all([
        db().collection('sermons').where('userId', '==', uid).limit(1).get(),
        db().collection('exegeticalPapers').where('ownerId', '==', uid).limit(1).get(),
    ]);
    return !sermones.empty || !trabajos.empty;
}

const EN_PARALELO = 5;

export type ResumenDelCiclo = Record<'revisadas' | 'enviados' | 'baja' | 'omitidos' | 'errores', number>;

/** Una cuenta: manda a lo sumo UN correo por corrida. */
export async function atenderCuenta(
    doc: FirebaseFirestore.QueryDocumentSnapshot,
    ahora: Date,
    precios: Record<string, number>,
    resumen: ResumenDelCiclo,
): Promise<void> {
    const d = doc.data();
    const inicio = aFecha(d.trial?.inicio);
    const fin = aFecha(d.trial?.fin);
    const correo = typeof d.email === 'string' ? d.email : null;
    if (!inicio || !fin || !correo) return;
    if (!cercaDeUnCorreo(inicio, fin, ahora)) return; // Sin lecturas: no le toca nada esta hora.

    const ajustes = await doc.ref.collection('settings').doc('avisosDeCuenta').get();
    const zona = zonaValida(ajustes.get('zonaHoraria'));
    const reclamos = await doc.ref.collection('correosDelCiclo').get();
    const derecho = derechoEfectivo(d as never, ahora);

    const debidos = correosDebidos({
        inicio, fin, zona,
        origen: typeof d.trial?.origen === 'string' ? d.trial.origen : null,
        situacion: derecho.situacion,
        enviados: new Set(reclamos.docs.map((r) => r.id)),
    }, ahora);
    const clave: ClaveDelCiclo | undefined = debidos[0];
    if (!clave) return;
    // Las novedades que se cruzaron con este correo ya no se mandan: dos
    // correos en la misma hora no, y un consejo atrasado pierde sentido.
    for (const otra of debidos.slice(1)) {
        if (ES_AVISO[otra]) continue;
        await doc.ref.collection('correosDelCiclo').doc(claveCompleta(otra, inicio))
            .create({ estado: 'omitido', motivo: 'se-cruzo', con: clave, en: FieldValue.serverTimestamp() })
            .catch(() => undefined);
        resumen.omitidos++;
    }

    const ref = doc.ref.collection('correosDelCiclo').doc(claveCompleta(clave, inicio));
    if (clave === 'dia10' && (await hizoUnEstudio(doc.id))) {
        await ref.create({ estado: 'omitido', motivo: 'ya-estudio', en: FieldValue.serverTimestamp() }).catch(() => undefined);
        resumen.omitidos++;
        return;
    }

    try {
        await ref.create({ estado: 'enviando', en: FieldValue.serverTimestamp() });
    } catch {
        return; // Otra corrida ya lo reclamó.
    }

    const locale: Locale = d.preferredLanguage === 'en' ? 'en' : 'es';
    try {
        const html = await render(CorreoDelCiclo({
            clave,
            datos: { nombre: primerNombre(d.displayName, locale), locale, fechaFin: fechaLarga(fin, zona, locale), precios: preciosEn(precios, locale) },
        }));
        const delFundador = esCorreoDelFundador(clave);
        const r = await enviarCorreo({
            para: correo,
            asunto: asuntoDelCiclo(clave, locale),
            html,
            // La bienvenida es novedad (se puede desactivar); el fin de la
            // prueba es un aviso de la cuenta.
            tipo: ES_AVISO[clave] ? 'aviso' : 'novedades',
            ...(delFundador ? { de: REMITENTE_DEL_FUNDADOR, responderA: 'ricardo@dosfilos.com' } : {}),
            idempotencia: `ciclo_${doc.id}_${ref.id}`,
        });
        await ref.set({ estado: r.enviado ? 'enviado' : 'baja', zona, en: FieldValue.serverTimestamp() }, { merge: true });
        if (r.enviado) resumen.enviados++; else resumen.baja++;
    } catch (e) {
        await ref.delete().catch(() => undefined); // La corrida siguiente reintenta.
        resumen.errores++;
        console.error(`[ciclo] ${clave} falló para ${doc.id}`, e);
    }
}

export async function correrCiclo(ahora: Date): Promise<ResumenDelCiclo> {
    const resumen: ResumenDelCiclo = { revisadas: 0, enviados: 0, baja: 0, omitidos: 0, errores: 0 };
    // Toda prueba viva o que terminó hace poco (el correo del día 30 tiene ventana de 36 h).
    const desde = Timestamp.fromMillis(ahora.getTime() - 3 * 24 * 60 * 60 * 1000);
    const snap = await db().collection('users').where('trial.fin', '>=', desde).get();
    if (snap.empty) return resumen;
    const precios = await leerPrecios();
    // De a pocos en paralelo: rápido sin saturar Resend (límite por segundo).
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += EN_PARALELO) {
        await Promise.all(docs.slice(i, i + EN_PARALELO).map(async (doc) => {
            resumen.revisadas++;
            try {
                await atenderCuenta(doc, ahora, precios, resumen);
            } catch (e) {
                resumen.errores++;
                console.error(`[ciclo] no se pudo atender ${doc.id}`, e);
            }
        }));
    }
    return resumen;
}

export const sendNurtureEmails = onSchedule(
    { schedule: 'every 60 minutes', timeZone: 'UTC', timeoutSeconds: 540, secrets: ['RESEND_API_KEY', 'CORREO_FIRMA'] },
    async () => {
        const r = await correrCiclo(new Date());
        console.log(`[ciclo] ${JSON.stringify(r)}`);
    },
);
