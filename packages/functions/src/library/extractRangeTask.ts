import { onTaskDispatched } from 'firebase-functions/v2/tasks';
import { getFunctions } from 'firebase-admin/functions';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { camposDeMedicion, capaDeTextoPorPagina, medirExtraccion } from './medirExtraccion';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { extraerRangoDelPdf } from './geminiExtraction';


import { rutaDeRango } from './corridaDeExtraccion';
import {
    procesarRango,
    type CargaDeRango,
    type PuertasDeRango,
} from './procesarRango';

// `CargaDeRango` se define junto a la orquestación y se reexporta acá porque
// es el contrato de la cola: quien encola lo importa desde la tarea.
export type { CargaDeRango };
import { ensamblarDesdeRangos, limpiarRangos } from './ensamblarExtraccion';
import { motivoDeLibroVacio } from './libroVacio';
import { parseFirebaseStorageLocation } from './storageLocation';
import { truncateUtf8 } from './truncateUtf8';
import { consumePagesAdmin } from './processingBalance';
import { censusOf } from './scriptCensus';
import { MODEL_VISION } from '../llm/modelCatalog';
import { conAtribucion } from '../llm/atribucionDeConsumo';
import { anotarRango, cerrarFicha, rutaDeFicha } from './fichaDeCorrida';
import { esGeminiSinSaldo, MENSAJE_SIN_SALDO } from '../llm/geminiSinSaldo';
import { registrarSinSaldo } from '../llm/estadoDelModelo';

export const EXTRACTION_VERSION = '6.0-gemini-cola';
const FIRESTORE_TEXT_LIMIT_BYTES = 900_000;
const COLA = 'locations/us-central1/functions/extractRangeTask';

/** Encola un rango. Se usa desde el callable que arranca y desde esta misma tarea. */
export async function encolarRango(carga: CargaDeRango): Promise<void> {
    await getFunctions().taskQueue(COLA).enqueue(carga, { dispatchDeadlineSeconds: 900 });
}

/**
 * Un rango de páginas de un libro, extraído por visión.
 *
 * POR QUÉ EXISTE. La extracción entera vivía dentro de una invocación, y eso
 * tiene un techo duro: 900 s. Medido, un rango tarda ~200 s, así que caben
 * cuatro o cinco — suficiente para una gramática de 170 páginas y muy
 * insuficiente para un diccionario de 1 006, que necesita ~25. En treinta días
 * de registros, el camino de visión no completó NINGÚN libro de más de 80
 * páginas.
 *
 * Acá cada rango es su propia invocación, con sus propios 900 s y sus propios
 * reintentos, y encola al siguiente cuando termina. El libro deja de tener un
 * plazo único que cumplir.
 *
 * POR QUÉ CADENA Y NO ABANICO. El tamaño de rango se MIDE del primero (ver
 * `calibrarTanda`). Encolarlos todos de entrada obligaría a adivinar ese
 * número, que es justamente lo que se eliminó al medirlo. La cadena paga reloj
 * de pared —un diccionario son ~83 min— y a cambio nunca adivina. El abanico es
 * una optimización posterior, cuando la cadena esté probada.
 *
 * LO QUE ESTA TAREA GARANTIZA:
 *
 * - **Idempotencia.** Cloud Tasks reintenta. Una tarea que murió DESPUÉS de
 *   escribir su rango no vuelve a pagar la llamada al modelo: mira si su
 *   archivo ya existe y sigue de largo.
 * - **Latido.** Escribe `extractionHeartbeatAt` al empezar y al terminar. Sin
 *   eso, `sweepStalledExtractions` mataría a los 20 minutos un diccionario que
 *   legítimamente tarda 83: ese barrido decide por la hora de ARRANQUE, y con
 *   la cadena esa hora deja de significar nada.
 * - **Una corrida a la vez.** Una tarea cuyo `runId` ya no es el vigente se
 *   retira. Dos extracciones del mismo libro lanzadas con minutos de
 *   diferencia mezclarían sus páginas sin forma de saber cuál es cuál.
 * - **Un libro cerrado no se retoca.** Una tarea de la corrida VIGENTE que
 *   reaparece después de que la cadena terminó también se retira: los rangos ya
 *   se borraron y lo único que podría hacer es ensamblar un libro a medias
 *   encima de uno completo.
 */
/** Intentos de Cloud Tasks por rango. El último deja el fallo por escrito. */
const MAX_INTENTOS = 3;

export const extractRangeTask = onTaskDispatched(
    {
        region: 'us-central1',
        memory: '2GiB',
        timeoutSeconds: 900,
        secrets: ['GEMINI_API_KEY'],
        retryConfig: {
            // Tres intentos. Lo que se arregla solo acá es una caída transitoria
            // de la API; lo que no, queda escrito como `failed` con el rango que
            // rompió, y los rangos ya hechos se conservan.
            maxAttempts: MAX_INTENTOS,
            minBackoffSeconds: 30,
        },
        rateLimits: {
            // La cadena procesa un rango por vez POR LIBRO, pero pueden correr
            // varios libros a la vez. Tres es el mismo techo que usa el
            // indexado para no pelear contra la cuota del modelo.
            maxConcurrentDispatches: 3,
        },
    },
    async (req) => {
        const carga = req.data as CargaDeRango;
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            console.error(`[Rango] ${carga?.resourceId}: falta GEMINI_API_KEY`);
            throw new Error('falta GEMINI_API_KEY');
        }

        try {
            // Lo que cueste este rango se anota en la ficha de su corrida.
            const resultado = await conAtribucion(rutaDeFicha(carga.runId), () =>
                procesarRango(puertasReales(apiKey), carga));

            if (resultado.estado !== 'descartado') {
                await anotarRango(getFirestore(), carga.runId, req.retryCount > 0);
            }

            if (resultado.estado === 'descartado') {
                console.log(`[Rango] ${carga?.resourceId}: ${resultado.motivo}; se retira`);
            } else if (resultado.estado === 'siguiente') {
                console.log(
                    `⛓️ [Rango] ${carga.resourceId}: encolado ${resultado.rango.desde}-${resultado.rango.hasta}` +
                    ` (de a ${resultado.tamano})`,
                );
            }
        } catch (err) {
            // Sin saldo en la cuenta del modelo, reintentar no arregla nada: los
            // tres intentos se iban en un minuto y la cadena moría igual. Se
            // detiene AHORA, en un estado que «Reanudar» sabe continuar, y NO se
            // relanza: un error relanzado es lo que hace reintentar a Cloud Tasks.
            if (esGeminiSinSaldo(err)) {
                await pausarPorFaltaDeSaldo(carga);
                return;
            }
            // Un error se propaga a propósito: es lo que hace que Cloud Tasks
            // reintente, y la idempotencia evita repetir lo ya hecho. Pero el
            // ÚLTIMO intento tiene que dejar constancia: si no, la cadena se
            // detiene sin decir nada y el recurso se queda en «procesando» con
            // su barra en cero hasta que el barrido lo recoja veinte minutos
            // después. Un PDF cifrado se quedó así, y desde la pantalla era
            // indistinguible de un libro que tarda.
            if (req.retryCount >= MAX_INTENTOS - 1) {
                await marcarFalloDeRango(carga, err);
            }
            throw err;
        }
    },
);

/**
 * Escribe un fallo SOLO si la tarea sigue siendo de la cadena vigente.
 *
 * Una tarea de una corrida vieja —o de una generación que una reanudación ya
 * reemplazó— que falla después no puede marcar como caída a la cadena nueva,
 * que está viva: el libro quedaría «en pausa» con alguien trabajando, y
 * «Reanudar» lanzaría una segunda cadena encima. Devuelve si escribió.
 */
async function marcarSiEsLaVigente(carga: CargaDeRango, patch: Record<string, unknown>): Promise<boolean> {
    const db = getFirestore();
    const ref = db.collection('library_resources').doc(carga.resourceId);
    try {
        return await db.runTransaction(async (tx) => {
            const d = (await tx.get(ref)).data();
            const vigente = d?.extractionRunId === carga.runId
                && (carga.generacion ?? 0) === (typeof d?.extractionGeneracion === 'number' ? d.extractionGeneracion : 0)
                && d?.textExtractionStatus === 'processing';
            if (!vigente) {
                console.warn(`[Rango] ${carga.resourceId}: la tarea ya no es de la cadena vigente; no se marca el fallo`);
                return false;
            }
            tx.update(ref, patch);
            return true;
        });
    } catch (escritura) {
        console.error(`[Rango] ${carga.resourceId}: no se pudo escribir el fallo:`, escritura);
        return false;
    }
}

/**
 * La cuenta del modelo se quedó sin saldo a mitad de un libro.
 *
 * Lo leído se conserva —los rangos en Storage, la corrida, el avance— para que
 * «Reanudar» siga desde el último tramo sin volver a pagarlo. El usuario ve que
 * el problema es nuestro y no de su libro, y el operador recibe el aviso.
 */
async function pausarPorFaltaDeSaldo(carga: CargaDeRango): Promise<void> {
    const rango = `${carga.desde}-${carga.hasta}`;
    console.error(`[Rango] ${carga.resourceId}: sin saldo del modelo en el rango ${rango}; la cadena se detiene`);
    const db = getFirestore();
    await registrarSinSaldo(db, 'extraccion');
    const escrito = await marcarSiEsLaVigente(carga, {
        textExtractionStatus: 'failed',
        extractionError: MENSAJE_SIN_SALDO,
        extractionFailureReason: 'sin-saldo',
        extractionAttemptedAt: new Date(),
        updatedAt: new Date(),
    });
    if (!escrito) return;
    await cerrarFicha(db, carga.runId, {
        outcome: 'failed',
        reason: `rango ${rango}: sin saldo del modelo`,
        pagesExpected: carga.totalPaginas,
    });
}

/**
 * Deja el fallo donde el usuario lo ve, con el rango que rompió.
 *
 * No borra lo hecho: los rangos ya extraídos siguen en Storage y un
 * reintento los saltea. Lo que cambia es que la pantalla deja de mostrar
 * un progreso que ya no avanza.
 */
async function marcarFalloDeRango(carga: CargaDeRango, err: unknown): Promise<void> {
    const motivo = err instanceof Error ? err.message : String(err);
    const rango = `${carga.desde}-${carga.hasta}`;
    console.error(`[Rango] ${carga.resourceId}: último intento del rango ${rango} falló — ${motivo}`);
    const escrito = await marcarSiEsLaVigente(carga, {
        textExtractionStatus: 'failed',
        extractionError: mensajeParaLaPantalla(motivo, rango),
        extractionFailureReason: 'error',
        extractionAttemptedAt: new Date(),
        updatedAt: new Date(),
    });
    if (!escrito) return;
    await cerrarFicha(getFirestore(), carga.runId, {
        outcome: 'failed',
        reason: `rango ${rango}: ${motivo}`,
        pagesExpected: carga.totalPaginas,
    });
}

/**
 * El error técnico, dicho de forma que se pueda actuar.
 *
 * Un PDF cifrado no se arregla reintentando —hay que quitarle la
 * protección o subir otra copia—, y decir «error al procesar» manda al
 * usuario a repetir lo que ya falló tres veces.
 */
export function mensajeParaLaPantalla(motivo: string, rango: string): string {
    // Los cifrados sin contraseña se descifran al entrar (`reemplazarPdfCifrado`);
    // si uno llega igual hasta acá, reprocesarlo lo descifra.
    if (/encrypted/i.test(motivo)) {
        return 'El PDF está protegido y no se pudieron recortar sus páginas. '
            + 'Vuelve a procesarlo; si sigue fallando, sube otra copia sin protección.';
    }
    return `El procesamiento falló en las páginas ${rango} y no pudo continuar. Vuelve a intentarlo.`;
}

/**
 * Las puertas contra la nube de verdad.
 *
 * La orquestación vive en `procesarRango`, que no conoce Firestore ni Storage.
 * Esto es el adaptador: lo único que hace es traducir cada operación a su
 * servicio. Se separaron porque los dos defectos que rompieron la extracción en
 * cola estaban en el cableado y no en las piezas, y mientras todo esto viviera
 * dentro del cuerpo del disparador no había forma de recorrerlo sin la
 * plataforma.
 */
function puertasReales(apiKey: string): PuertasDeRango {
    const db = getFirestore();
    const refDe = (id: string) => db.collection('library_resources').doc(id);

    return {
        async leerRecurso(resourceId) {
            const snap = await refDe(resourceId).get();
            if (!snap.exists) return null;
            const d = snap.data()!;
            return {
                userId: d.userId,
                extractionRunId: d.extractionRunId,
                textExtractionStatus: d.textExtractionStatus,
                extractionGeneracion: typeof d.extractionGeneracion === 'number' ? d.extractionGeneracion : undefined,
            };
        },

        async latir(resourceId) {
            await refDe(resourceId).update({ extractionHeartbeatAt: FieldValue.serverTimestamp() });
        },

        async rangoYaEscrito(recurso, carga, rango) {
            const ruta = rutaDeRango(recurso.userId, carga.resourceId, carga.runId, rango);
            const [existe] = await getStorage().bucket().file(ruta).exists();
            if (existe) {
                console.log(`[Rango] ${carga.resourceId} ${rango.desde}-${rango.hasta}: ya estaba escrito; se salta la lectura`);
            }
            return existe;
        },

        async extraerRango(recurso, carga, rango, laSiguienteRelee) {
            const snap = await refDe(carga.resourceId).get();
            const { bucket: nombreBucket, path: rutaPdf } = parseFirebaseStorageLocation(
                snap.data()?.storageUrl || '', getStorage().bucket().name,
            );
            const temporal = path.join(
                os.tmpdir(), `${carga.resourceId}-${carga.runId}-${rango.desde}-${rango.hasta}.pdf`,
            );
            await getStorage().bucket(nombreBucket).file(rutaPdf).download({ destination: temporal });
            try {
                console.log(
                    `📦 [Rango] ${carga.resourceId}: páginas ${rango.desde}-${rango.hasta} de ${carga.totalPaginas}`,
                );
                return await extraerRangoDelPdf(
                    temporal, carga.resourceId, apiKey, rango.desde, rango.hasta,
                    { userId: recurso.userId, laSiguienteRelee },
                );
            } finally {
                try { fs.unlinkSync(temporal); } catch { /* el temporal ya no importa */ }
            }
        },

        async guardarRango(recurso, carga, rango, paginas) {
            const ruta = rutaDeRango(recurso.userId, carga.resourceId, carga.runId, rango);
            await getStorage().bucket().file(ruta).save(JSON.stringify(paginas), {
                contentType: 'application/json; charset=utf-8',
                metadata: { resourceId: carga.resourceId, runId: carga.runId, rango: `${rango.desde}-${rango.hasta}` },
            });
            console.log(
                `✅ [Rango] ${carga.resourceId} ${rango.desde}-${rango.hasta}: ${paginas.length} páginas guardadas`,
            );
        },

        async guardarTamano(resourceId, tamano, densidadMaxima) {
            console.log(`📐 [Rango] ${resourceId}: el resto va de a ${tamano} páginas`);
            await refDe(resourceId).update({ paginasPorTanda: tamano, densidadMaximaDeCorrida: densidadMaxima });
        },

        async guardarAvance(resourceId, avance) {
            await refDe(resourceId).update({
                extractionHeartbeatAt: FieldValue.serverTimestamp(),
                extractionProgress: avance,
                updatedAt: new Date(),
            });
        },

        encolar: encolarRango,

        async terminar(recurso, carga) {
            const snap = await refDe(carga.resourceId).get();
            await ensamblarYGuardar(
                refDe(carga.resourceId), recurso.userId, carga.resourceId,
                carga.runId, carga.totalPaginas, snap.data()!.userId,
            );
        },
    };
}

/**
 * Ensambla, guarda y deja el recurso listo.
 *
 * Si el ensamblado falla —le falta un tramo—, el recurso queda `failed` con el
 * motivo y **los rangos NO se borran**: un reintento los reusa por
 * idempotencia, en vez de volver a pagar el libro entero.
 */
async function ensamblarYGuardar(
    ref: FirebaseFirestore.DocumentReference,
    userId: string,
    resourceId: string,
    runId: string,
    totalPaginas: number,
    dueño: string,
): Promise<void> {
    const libro = await ensamblarDesdeRangos(userId, resourceId, runId, totalPaginas);

    // Antes de escribir nada: un libro que volvió en blanco no reemplaza al
    // que el recurso ya tenía. Ortiz terminó «listo» con trece caracteres por
    // página, cobró sus 807 y pisó el texto bueno; lo que estaba guardado se
    // perdió en la misma operación que lo dio por exitoso.
    const vacio = motivoDeLibroVacio({ pageCount: libro.pageCount, textLength: libro.text.length });
    if (vacio) {
        console.error(`[Rango] ${resourceId}: ${vacio}`);
        await ref.update({
            textExtractionStatus: 'failed',
            extractionError: vacio,
            extractionFailureReason: 'error',
            extractionAttemptedAt: new Date(),
            extractionProgress: FieldValue.delete(),
            updatedAt: new Date(),
        });
        await cerrarFicha(getFirestore(), runId, {
            outcome: 'failed',
            reason: vacio,
            extractionVersion: EXTRACTION_VERSION,
            pagesExpected: totalPaginas,
            pagesEmitted: libro.pageCount,
            text: libro.text,
        });
        await limpiarRangos(userId, resourceId, runId);
        return;
    }

    // Lo que faltó, medido contra el PDF (auditoría 2026-10-15): además de las
    // páginas que ningún tramo devolvió, las que volvieron vacías teniendo
    // texto en el PDF. Si el PDF no se puede leer, quedan las ausentes.
    const medicion = medirExtraccion(libro.markdown, totalPaginas, await capaDelPdfDelRecurso(ref), libro.text);

    const bucket = getStorage().bucket();
    const mdPath = `users/${userId}/library/${resourceId}/structured.md`;
    await bucket.file(mdPath).save(libro.markdown, {
        contentType: 'text/markdown; charset=utf-8',
        metadata: { resourceId, extractionVersion: EXTRACTION_VERSION },
    });

    const recortado = truncateUtf8(libro.text, FIRESTORE_TEXT_LIMIT_BYTES);

    await ref.update({
        textContent: recortado,
        textExtractionStatus: 'ready',
        extractedAt: new Date(),
        pageCount: libro.pageCount,
        characterCount: libro.text.length,
        extractedWithGemini: true,
        extractedWithLlamaParse: false,
        extractionVersion: EXTRACTION_VERSION,
        structuredContentUrl: `gs://${bucket.name}/${mdPath}`,
        needsReindex: true,
        wasTruncated: recortado.length < libro.text.length,
        // El motivo del intento anterior se limpia: un recurso que termina bien
        // no puede seguir mostrándose como fallido.
        extractionError: null,
        extractionFailureReason: null,
        // Qué páginas no volvieron. El piso de cobertura ya decidió que el
        // libro sirve; esto deja constancia de lo que igual se perdió, para que
        // una cita a una página ausente pueda avisarse.
        ...camposDeMedicion(medicion, FieldValue.delete()),
        // Este camino no escribía el censo, así que un libro largo quedaba sin
        // él —o con el de su extracción anterior— y la tarjeta juzgaba texto
        // que ya no existía.
        scriptCensus: censusOf(libro.text),
        extractionModel: MODEL_VISION,
        extractionProgress: FieldValue.delete(),
        updatedAt: new Date(),
    });

    await cerrarFicha(getFirestore(), runId, {
        outcome: 'ready',
        extractionVersion: EXTRACTION_VERSION,
        model: MODEL_VISION,
        pagesExpected: totalPaginas,
        pagesEmitted: libro.pageCount,
        pagesMissing: medicion.paginasFaltantes.total,
        text: libro.text,
    });

    console.log(
        `🧩 [Rango] ${resourceId}: ${libro.pageCount} páginas de ${libro.rangosLeidos} rangos — listo` +
        (libro.faltantes.total > 0
            ? `; FALTAN ${libro.faltantes.total}: ${libro.faltantes.paginas.slice(0, 10).join(', ')}`
            : ''),
    );

    // El cobro y la limpieza van DESPUÉS de guardar, y sus fallos no revierten
    // nada: la extracción ya salió bien y no se le devuelve un libro roto a
    // nadie por un contador.
    try {
        await consumePagesAdmin(dueño, 'standard', libro.pageCount);
    } catch (err) {
        console.warn(`[Rango] ${resourceId}: no se pudo descontar el saldo:`, err);
    }
    await limpiarRangos(userId, resourceId, runId);
}

/** La capa de texto del PDF del recurso, para medir; `null` si no se puede. */
async function capaDelPdfDelRecurso(ref: FirebaseFirestore.DocumentReference): Promise<number[] | null> {
    try {
        const snap = await ref.get();
        const { bucket, path: ruta } = parseFirebaseStorageLocation(snap.data()?.storageUrl || '', getStorage().bucket().name);
        const [buffer] = await getStorage().bucket(bucket).file(ruta).download();
        return await capaDeTextoPorPagina(buffer, 120_000);
    } catch (err) {
        console.warn('[Rango] no se pudo leer el PDF para medir', err instanceof Error ? err.message : err);
        return null;
    }
}
