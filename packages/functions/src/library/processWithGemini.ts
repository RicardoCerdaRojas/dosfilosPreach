import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getStorage } from 'firebase-admin/storage';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { esGeminiSinSaldo, MENSAJE_SIN_SALDO_PASADA_UNICA, CODIGO_SIN_SALDO } from '../llm/geminiSinSaldo';
import { registrarSinSaldo } from '../llm/estadoDelModelo';
import { camposDeMedicion, capaDeTextoPorPagina, medirExtraccion } from './medirExtraccion';
import { truncateUtf8 } from './truncateUtf8';
import { appCheckCallableOptions } from '../config/appCheckOptions';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { extractWithGemini, BATCH_THRESHOLD_PAGES } from './geminiExtraction';
import { arrancarExtraccionEnCola } from './arrancarExtraccionEnCola';
import { salidaCortada } from './partirTanda';
import { randomUUID } from 'crypto';
import { censusOf } from './scriptCensus';
import { MODEL_VISION } from '../llm/modelCatalog';
import { conAtribucion } from '../llm/atribucionDeConsumo';
import { abrirFicha, anotarEncolado, cerrarFicha, cronometrar, preflightDe, rutaDeFicha } from './fichaDeCorrida';
import { consumePagesAdmin } from './processingBalance';
import { PdfConContrasenaError, prepararPdfDescargado } from './reemplazarPdfCifrado';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse');

interface ProcessRequest {
    resourceId: string;
    /** Re-extract even if the resource is already on the Gemini-standard path. */
    force?: boolean;
}

const EXTRACTION_VERSION = '4.0-gemini-standard';
const GEMINI_FILE_SIZE_LIMIT_BYTES = 50 * 1024 * 1024;
/** Tope cuando el libro va en cola: ahí el archivo completo nunca se sube. */
const GEMINI_FILE_SIZE_LIMIT_EN_COLA = 300 * 1024 * 1024;
const FIRESTORE_TEXT_LIMIT_BYTES = 900_000;

/**
 * Callable: vuelve a extraer un recurso LEYENDO SUS PÁGINAS COMO IMAGEN, a
 * partir del PDF que ya está en Storage.
 *
 * Existía admin-only, y eso dejaba un hueco caro: un libro extraído por la ruta
 * equivocada —leyendo una capa de texto que perdió su griego o su hebreo— sólo
 * se podía arreglar borrándolo y subiéndolo de nuevo. El botón de «reprocesar»
 * de la tarjeta NO sirve para eso: re-indexa el `structured.md` ya extraído, o
 * sea el mismo texto malo.
 *
 * Medido sobre una biblioteca real, cinco obras hebreas entraron así. A mano
 * son cinco borrados y cinco subidas, con el PDF ya guardado del otro lado.
 *
 * Cobra páginas estándar, que es la bolsa de esta ruta.
 *
 * Output contract is **identical** to `reprocessWithLlamaParse`:
 *   - `structured.md` in Cloud Storage at `users/{uid}/library/{rid}/structured.md`
 *     using `<!-- page: N -->` markers (consumed by `markdownChunker.ts`).
 *   - `textContent` Firestore field with `[PAGE N]` markers (truncated to 900 KB).
 *   - Firestore updates: `textExtractionStatus`, `pageCount`, `characterCount`,
 *     `extractionVersion`, `structuredContentUrl`, `extractedWithGemini: true`,
 *     `extractedWithLlamaParse: false`, `needsReindex: true`.
 *
 * The downstream pipeline (chunker, embeddings, RAG retrieval) does not need
 * to change.
 */
export const processWithGemini = onCall<ProcessRequest>(
    {
        ...appCheckCallableOptions(),
        region: 'us-central1',
        memory: '2GiB',
        timeoutSeconds: 900,
        secrets: ['GEMINI_API_KEY'],
    },
    async (request) => {
        console.log(`[ProcessGemini] Called by ${request.auth?.token?.email ?? 'unauthenticated'}`);

        if (!request.auth) {
            throw new HttpsError('unauthenticated', 'Hay que iniciar sesión.');
        }

        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            throw new HttpsError('failed-precondition', 'GEMINI_API_KEY not configured');
        }

        const { resourceId, force = false } = request.data;
        if (!resourceId) throw new HttpsError('invalid-argument', 'resourceId is required');

        const db = getFirestore();
        const storage = getStorage();
        const resourceRef = db.collection('library_resources').doc(resourceId);
        const snap = await resourceRef.get();
        if (!snap.exists) throw new HttpsError('not-found', `Resource ${resourceId} not found`);

        const data = snap.data()!;

        // El dueño, o el admin. Antes esto estaba cerrado con un correo a mano,
        // así que la única forma de re-extraer un libro por la ruta de imágenes
        // era borrarlo y volver a subirlo —y eso hace falta seguido: un libro
        // extraído leyendo una capa de texto envenenada sólo se arregla
        // leyéndolo de nuevo como imagen, y el PDF ya está en Storage—.
        const esAdmin = request.auth.token?.email === 'rdocerda@gmail.com';
        if (!esAdmin && data.userId !== request.auth.uid) {
            throw new HttpsError('permission-denied', 'Este recurso no es tuyo.');
        }

        if (!force && data.extractionVersion === EXTRACTION_VERSION) {
            return { success: true, skipped: true, reason: 'already-gemini-standard' };
        }

        const { bucket: bucketName, path: storagePath } = parseFirebaseStorageLocation(
            data.storageUrl,
            'dosfilosapp.firebasestorage.app',
        );
        if (!storagePath) {
            throw new HttpsError(
                'failed-precondition',
                `Resource ${resourceId}: could not parse storageUrl "${data.storageUrl}"`,
            );
        }

        const bucket = storage.bucket(bucketName);
        const file = bucket.file(storagePath);

        const tempFilePath = path.join(os.tmpdir(), `${resourceId}.pdf`);
        await file.download({ destination: tempFilePath });
        // Un libro subido antes de que se descifraran los PDF al entrar.
        try {
            await prepararPdfDescargado(file, tempFilePath);
        } catch (err) {
            try { fs.unlinkSync(tempFilePath); } catch { /* ignore */ }
            if (err instanceof PdfConContrasenaError) throw new HttpsError('failed-precondition', err.message);
            throw err;
        }
        const stats = fs.statSync(tempFilePath);
        const sizeMB = stats.size / 1024 / 1024;
        console.log(`[ProcessGemini] ${data.title ?? resourceId}: ${sizeMB.toFixed(2)} MB`);

        // El tope depende de por dónde irá el libro: la cola no sube el archivo
        // completo, así que un fascículo de 94 MB que antes se rechazaba de
        // plano ahora se puede leer rango por rango.
        // El número de páginas sale del recurso, que ya lo tiene: esto es una
        // REEXTRACCIÓN de un archivo ya procesado. La lectura previa con
        // pdf-parse ocurre más abajo, y esperar a ella para decidir el tope
        // obligaría a reordenar la descarga.
        const paginasConocidas = typeof data.pageCount === 'number' ? data.pageCount : undefined;
        const topeDeTamano = paginasConocidas && paginasConocidas > BATCH_THRESHOLD_PAGES
            ? GEMINI_FILE_SIZE_LIMIT_EN_COLA
            : GEMINI_FILE_SIZE_LIMIT_BYTES;
        if (stats.size > topeDeTamano) {
            try { fs.unlinkSync(tempFilePath); } catch { /* ignore */ }
            throw new HttpsError(
                'failed-precondition',
                `El archivo pesa ${sizeMB.toFixed(1)} MB y supera el tope de ` +
                `${(topeDeTamano / 1048576).toFixed(0)} MB para esta ruta.`,
            );
        }

        const runId = randomUUID();
        await abrirFicha(db, {
            runId,
            resourceId,
            userId: data.userId,
            path: 'reprocess-vision',
            fileBytes: stats.size,
            preflight: preflightDe(data.preflight),
        });
        const intentoGemini = cronometrar('gemini');

        try {
            await resourceRef.update({
                textExtractionStatus: 'processing',
                processingStartedAt: FieldValue.serverTimestamp(),
                // El avance de una cadena anterior ya no describe esta
                // corrida: si quedara y esta fallara, «Reanudar» retomaría
                // una lectura que el usuario ya dejó.
                extractionProgress: FieldValue.delete(),
                extractionFailureReason: null,
                updatedAt: new Date(),
            });

            // Pre-read page count via pdf-parse so the shared extractor
            // can route between single-pass and batched. Without this hint,
            // long PDFs would silently truncate at Gemini's 65K-token cap
            // (e.g. a 378-page commentary returning only the first 40
            // pages with finishReason=STOP). pdf-parse is fast and local;
            // we tolerate it failing and fall through with `undefined`,
            // which keeps the legacy single-pass path.
            let expectedPageCount: number | undefined;
            try {
                const buf = fs.readFileSync(tempFilePath);
                const meta = await pdfParse(buf, { max: 1 });
                if (typeof meta.numpages === 'number' && meta.numpages > 0) {
                    expectedPageCount = meta.numpages;
                    console.log(`[ProcessGemini] PDF has ${expectedPageCount} page(s) per pdf-parse`);
                }
            } catch (preReadErr: any) {
                console.warn(`[ProcessGemini] pdf-parse pre-read failed: ${preReadErr.message}`);
            }

            // ── Libro largo: se recorre en cola, no acá ──────────────────
            //
            // Por encima del umbral el libro no cabe en esta invocación. Un
            // diccionario de 1 006 páginas necesita ~25 rangos de ~200 s; el
            // tope son 900. En treinta días de registros, el camino de visión
            // no completó NINGÚN libro de más de 80 páginas por esta razón.
            //
            // Se decide y se encola, que es lo que sí cabe en el presupuesto de
            // un callable, y la cadena de `extractRangeTask` hace el trabajo.
            // El usuario recibe respuesta en segundos en vez de esperar quince
            // minutos a una llamada que iba a morir.
            if (expectedPageCount && expectedPageCount > BATCH_THRESHOLD_PAGES) {
                const encolado = await arrancarExtraccionEnCola(
                    resourceRef, resourceId, expectedPageCount,
                    typeof data.paginasPorTanda === 'number' ? data.paginasPorTanda : undefined,
                    runId,
                );
                try { fs.unlinkSync(tempFilePath); } catch { /* ignore */ }
                if (encolado) {
                    await anotarEncolado(db, runId, [{ engine: 'gemini-queue', outcome: 'queued', ms: 0 }], expectedPageCount);
                    return {
                        success: true, encolado: true,
                        pageCount: encolado.pageCount,
                        rangosEstimados: encolado.rangosEstimados,
                    };
                }
                // Si no se pudo encolar se sigue de largo y se extrae acá
                // mismo: la cola quita el techo, pero no puede ser un punto
                // único de fallo. Un libro chico entra igual y uno grande queda
                // como estaba antes de este cambio — nunca peor.
            }

            // La capa de texto se lee en paralelo con la extracción, no al
            // final: medir no puede empujar la función más allá de su plazo.
            const capaPromesa = capaDeTextoPorPagina(tempFilePath, 120_000);
            const extraer = () => conAtribucion(rutaDeFicha(runId), () => extractWithGemini(
                tempFilePath,
                resourceId,
                apiKey,
                expectedPageCount,
                {
                    // Atribuye el gasto de extracción al dueño del recurso.
                    userId: data.userId,
                    // Si este archivo ya se extrajo antes, se reusa el tamaño de
                    // tanda que se midió entonces: la primera tanda deja de ser
                    // una apuesta conservadora y el libro arranca a su ritmo.
                    paginasPorTanda: typeof data.paginasPorTanda === 'number' ? data.paginasPorTanda : undefined,
                },
            ));

            // Una pasada única que se corta por falta de salida no entra en una
            // respuesta: se sigue en cola, que lee de a rangos calibrados, en
            // vez de fallar. Misma regla que el disparador de subida.
            let resultado: Awaited<ReturnType<typeof extraer>>;
            try {
                resultado = await extraer();
            } catch (err) {
                if (!salidaCortada(err) || !expectedPageCount) throw err;
                console.warn(`[ProcessGemini] ${resourceId}: la pasada única se cortó; se sigue en cola`);
                const encolado = await arrancarExtraccionEnCola(
                    resourceRef, resourceId, expectedPageCount,
                    typeof data.paginasPorTanda === 'number' ? data.paginasPorTanda : undefined,
                    runId,
                );
                if (!encolado) throw err;
                await anotarEncolado(db, runId, [
                    intentoGemini('error', err),
                    { engine: 'gemini-queue', outcome: 'queued', ms: 0 },
                ], expectedPageCount);
                return {
                    success: true, encolado: true,
                    pageCount: encolado.pageCount,
                    rangosEstimados: encolado.rangosEstimados,
                };
            }
            const { text: extractedText, markdown: structuredMarkdown, pageCount, paginasPorTanda } = resultado;

            const textBytes = Buffer.byteLength(extractedText, 'utf8');
            let finalText = extractedText;
            let wasTruncated = false;
            if (textBytes > FIRESTORE_TEXT_LIMIT_BYTES) {
                // Por bytes, no por caracteres: 900 000 caracteres de griego o
                // hebreo pasan el límite de 1 MiB del documento (auditoría
                // 2026-10-15).
                finalText = truncateUtf8(extractedText, FIRESTORE_TEXT_LIMIT_BYTES);
                wasTruncated = true;
            }

            const userId: string = data.userId;
            const mdPath = `users/${userId}/library/${resourceId}/structured.md`;
            const mdFile = bucket.file(mdPath);
            await mdFile.save(structuredMarkdown, {
                contentType: 'text/markdown; charset=utf-8',
                metadata: { resourceId, extractionVersion: EXTRACTION_VERSION },
            });
            const structuredContentUrl = `gs://${bucketName}/${mdPath}`;

            // Lo que faltó, medido contra el PDF (auditoría 2026-10-15).
            const capa = await capaPromesa;
            const medicion = medirExtraccion(structuredMarkdown, expectedPageCount ?? capa?.length ?? null, capa, extractedText);

            await resourceRef.update({
                ...camposDeMedicion(medicion, FieldValue.delete()),
                textContent: finalText,
                textExtractionStatus: 'ready',
                extractedAt: new Date(),
                pageCount,
                characterCount: extractedText.length,
                extractedWithLlamaParse: false,
                extractedWithGemini: true,
                extractionVersion: EXTRACTION_VERSION,
                structuredContentUrl,
                needsReindex: true,
                wasTruncated,
                // Limpia el motivo del fallo anterior. Sin esto un recurso que
                // se reprocesa bien conserva el «superó el tiempo máximo» del
                // intento fallido y se muestra como roto estando sano.
                extractionError: null,
                extractionFailureReason: null,
                extractionModel: MODEL_VISION,
                // Sin esto el recurso conservaba el censo de su extracción
                // anterior, y la tarjeta juzgaba un texto que ya no existe.
                scriptCensus: censusOf(extractedText),
                // Sólo lo escribe la ruta batcheada; un PDF corto se lee de una
                // pasada y no tiene tamaño de tanda que recordar.
                ...(paginasPorTanda ? { paginasPorTanda } : {}),
                updatedAt: new Date(),
            });

            // Debit the standard processing balance for the actual pages consumed.
            // Admin uploads run on rdocerda's account; we still log the spend so
            // dashboards reflect it. Errors here are non-fatal — extraction
            // already succeeded; we don't want to roll back a successful parse.
            try {
                await consumePagesAdmin(data.userId, 'standard', pageCount);
            } catch (balanceErr: any) {
                console.warn(
                    `[ProcessGemini] Balance update skipped for ${data.userId}: ${balanceErr.message}`,
                );
            }

            await cerrarFicha(db, runId, {
                outcome: 'ready',
                extractionVersion: EXTRACTION_VERSION,
                model: MODEL_VISION,
                pagesExpected: expectedPageCount,
                pagesEmitted: pageCount,
                text: extractedText,
                engines: [intentoGemini('ok')],
            });

            console.log(`[ProcessGemini] ✅ ${resourceId}: ${pageCount} pages`);

            return {
                success: true,
                resourceId,
                pageCount,
                characterCount: extractedText.length,
                wasTruncated,
            };
        } catch (err: any) {
            const errorMessage = err?.message ?? 'Unknown error';
            console.error(`[ProcessGemini] ❌ ${resourceId}: ${errorMessage}`);
            // Sin saldo del modelo el problema es nuestro: mensaje honesto y
            // aviso al operador, en vez del JSON crudo del proveedor.
            const sinSaldo = esGeminiSinSaldo(err);
            if (sinSaldo) await registrarSinSaldo(db, 'extraccion');
            await resourceRef.update({
                textExtractionStatus: 'failed',
                extractionError: sinSaldo ? MENSAJE_SIN_SALDO_PASADA_UNICA : errorMessage,
                extractionFailureReason: sinSaldo ? 'sin-saldo' : 'error',
                updatedAt: new Date(),
            });
            await cerrarFicha(db, runId, { outcome: 'failed', reason: errorMessage, engines: [intentoGemini('error', errorMessage)] });
            if (sinSaldo) throw new HttpsError('unavailable', MENSAJE_SIN_SALDO_PASADA_UNICA, { code: CODIGO_SIN_SALDO });
            throw new HttpsError('internal', `Gemini standard extraction failed: ${errorMessage}`);
        } finally {
            try { fs.unlinkSync(tempFilePath); } catch { /* ignore */ }
        }
    },
);


/**
 * Same parser used by `reprocessWithLlamaParse`. Duplicated here intentionally
 * to keep the two callables independent (we may evolve their resilience
 * separately as we move from premium-only to hybrid).
 */
function parseFirebaseStorageLocation(
    url: string,
    defaultBucket: string,
): { bucket: string; path: string } {
    if (!url) return { bucket: defaultBucket, path: '' };

    const gsMatch = url.match(/^gs:\/\/([^/]+)\/(.+)$/);
    if (gsMatch) {
        return { bucket: gsMatch[1], path: decodeURIComponent(gsMatch[2]) };
    }

    const fbMatch = url.match(/\/v0\/b\/([^/]+)\/o\/([^?]+)/);
    if (fbMatch) {
        return { bucket: fbMatch[1], path: decodeURIComponent(fbMatch[2]) };
    }

    const gcsMatch = url.match(/^https?:\/\/storage\.googleapis\.com\/([^/]+)\/(.+?)(\?|$)/);
    if (gcsMatch) {
        return { bucket: gcsMatch[1], path: decodeURIComponent(gcsMatch[2]) };
    }

    return { bucket: defaultBucket, path: '' };
}
