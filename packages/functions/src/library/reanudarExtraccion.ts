import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { appCheckCallableOptions } from '../config/appCheckOptions';
import { corridaSigueViva, rutaDeRango } from './corridaDeExtraccion';
import { encolarRango } from './encolarRango';
import { cerrarFicha, rutaDeFicha } from './fichaDeCorrida';
import { inicioSinLaPausa, pausaDeLaCadena, planDeReanudacion, type RecursoParaReanudar } from './planDeReanudacion';

interface PedidoDeReanudar {
    resourceId?: unknown;
}

const ADMIN_EMAIL = 'rdocerda@gmail.com';

/**
 * «Reanudar»: continúa una extracción en cola que se cortó, desde el último
 * tramo leído y con la MISMA corrida, en vez de volver a leer y pagar el libro.
 *
 * La decisión de desde dónde sigue vive en `planDeReanudacion` (pura y
 * probada). Acá sólo se autoriza, se comprueba que lo leído siga en Storage, se
 * marca el recurso en curso y se encola.
 *
 * No cobra: el saldo de páginas se descuenta al ensamblar el libro, una sola
 * vez, como en cualquier corrida.
 */
export const reanudarExtraccion = onCall<PedidoDeReanudar>(
    {
        ...appCheckCallableOptions(),
        region: 'us-central1',
        memory: '256MiB',
        timeoutSeconds: 60,
    },
    async (request) => {
        const uid = request.auth?.uid;
        if (!uid) throw new HttpsError('unauthenticated', 'Inicia sesión para continuar.');
        const resourceId = typeof request.data?.resourceId === 'string' ? request.data.resourceId : '';
        if (!resourceId) throw new HttpsError('invalid-argument', 'Falta el recurso.');

        const db = getFirestore();
        const ref = db.collection('library_resources').doc(resourceId);
        const snap = await ref.get();
        if (!snap.exists) throw new HttpsError('not-found', 'El libro ya no existe.');
        const d = snap.data()!;

        const esDueno = d.userId === uid;
        const esAdmin = request.auth?.token?.email === ADMIN_EMAIL && request.auth?.token?.email_verified === true;
        if (!esDueno && !esAdmin) {
            throw new HttpsError('permission-denied', 'Solo puedes reanudar tus propios libros.');
        }

        const plan = planDeReanudacion(resourceId, d as RecursoParaReanudar);
        if (!plan.ok) {
            console.warn(`[Reanudar] ${resourceId}: no se puede — ${plan.motivo}`);
            throw new HttpsError('failed-precondition', 'Este libro no tiene una lectura a medias para continuar. Vuelve a procesarlo.', { motivo: 'nada-que-continuar' });
        }

        // Sólo una cadena que el BARRIDO dio por caída puede seguir viva (si el
        // barrido se equivocó), y dos cadenas con la misma corrida leerían los
        // mismos tramos dos veces: se exige el mismo silencio que usa él. Las
        // que pararon por saldo o por agotar sus intentos ya no tienen tarea en
        // la cola, y su último latido es de hace segundos: exigirles silencio
        // bloquearía «Reanudar» justo cuando se recargó el saldo.
        const motivoPrevio = String(d.extractionFailureReason ?? '');
        const latido = d.extractionHeartbeatAt?.toDate?.() ?? null;
        if (motivoPrevio === 'stalled' && latido && corridaSigueViva(latido, null, new Date())) {
            throw new HttpsError('failed-precondition', 'Este libro todavía está trabajando. Espera unos minutos.', { motivo: 'en-curso' });
        }

        if (plan.rangoQueDebeExistir) {
            const ruta = rutaDeRango(d.userId, resourceId, plan.carga.runId, plan.rangoQueDebeExistir);
            const [existe] = await getStorage().bucket().file(ruta).exists();
            if (!existe) {
                console.warn(`[Reanudar] ${resourceId}: falta ${ruta}; lo leído ya no está`);
                throw new HttpsError('failed-precondition', 'Lo que ya se había leído de este libro no se conservó. Vuelve a procesarlo.', { motivo: 'nada-que-continuar' });
            }
        }

        // Pasar a «en curso» en una transacción que vuelve a mirar el estado:
        // dos clics seguidos no encolan dos cadenas. Y sube la GENERACIÓN: una
        // tarea de la cadena anterior que siga esperando en la cola trae la
        // misma corrida, y sin esto pasaría el guard y leería —y cobraría—
        // cada tramo dos veces junto a la cadena reanudada.
        // La pausa (del último tramo que avanzó a este clic) no es trabajo: se
        // descuenta del inicio del recurso y de la duración de la ficha.
        const { generacion, pausaMs } = await db.runTransaction(async (tx) => {
            const actual = (await tx.get(ref)).data();
            if (actual?.textExtractionStatus !== 'failed' || actual?.extractionRunId !== plan.carga.runId) {
                throw new HttpsError('failed-precondition', 'Este libro ya se está reanudando.', { motivo: 'en-curso' });
            }
            const siguiente = (typeof actual.extractionGeneracion === 'number' ? actual.extractionGeneracion : 0) + 1;
            const ahora = new Date();
            const pausa = pausaDeLaCadena(actual.extractionHeartbeatAt?.toDate?.() ?? null, ahora);
            const inicio = inicioSinLaPausa(actual.processingStartedAt?.toDate?.() ?? null, pausa, ahora);
            tx.update(ref, {
                extractionGeneracion: siguiente,
                textExtractionStatus: 'processing',
                extractionHeartbeatAt: FieldValue.serverTimestamp(),
                extractionError: null,
                extractionFailureReason: null,
                ...(inicio ? { processingStartedAt: inicio } : {}),
                updatedAt: ahora,
            });
            return { generacion: siguiente, pausaMs: pausa };
        });

        // La ficha se reabre ANTES de encolar: si el primer rango vuelve a
        // fallar enseguida, su cierre tiene que quedar encima de esta
        // reapertura, no debajo.
        try {
            await db.doc(rutaDeFicha(plan.carga.runId)).set({
                outcome: 'running',
                reason: null,
                finishedAt: null,
                durationMs: null,
                pausaMs: FieldValue.increment(pausaMs),
                queue: { resumes: FieldValue.increment(1) },
            }, { merge: true });
        } catch (err) {
            console.warn(`[Reanudar] ${resourceId}: no se pudo reabrir la ficha (no bloqueante)`, err);
        }

        try {
            await encolarRango({ ...plan.carga, generacion });
        } catch (err) {
            console.error(`[Reanudar] ${resourceId}: no se pudo encolar; se deja como estaba`, err);
            await ref.update({
                textExtractionStatus: 'failed',
                extractionFailureReason: motivoPrevio,
                extractionError: 'No se pudo reanudar ahora. Vuelve a intentarlo en unos minutos.',
                updatedAt: new Date(),
            });
            await cerrarFicha(db, plan.carga.runId, { outcome: 'failed', reason: 'no se pudo encolar la reanudación' });
            throw new HttpsError('unavailable', 'No se pudo reanudar ahora. Vuelve a intentarlo en unos minutos.');
        }

        console.log(
            `▶️ [Reanudar] ${resourceId}: corrida ${plan.carga.runId} desde ${plan.carga.desde}-${plan.carga.hasta}` +
            ` de ${plan.carga.totalPaginas}, generación ${generacion} (motivo previo: ${motivoPrevio}; por ${esDueno ? 'el dueño' : 'el admin'})`,
        );
        return { reanudado: true, desde: plan.carga.desde, totalPaginas: plan.carga.totalPaginas };
    },
);
