import { saldoDePaquete } from '../llm/pausaDelEsencial';
import { derechoEfectivo } from '../billing/derechoEfectivo';
import { onObjectFinalized } from 'firebase-functions/v2/storage';
import { getStorage } from 'firebase-admin/storage';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { LlamaParseClient, pagesToMarkedText, pagesToMarkdown } from './llamaParseClient';
import { recordLlamaParseUsage, selectAllLlamaParseAccounts, type SelectedLlamaParseAccount } from './llamaParseAccountSelector';
import { consumePagesAdmin } from './processingBalance';
import { avisoSinSaldoPremium, revisarSaldoPremium } from './saldoPremium';
import { extractWithGemini, BATCH_THRESHOLD_PAGES } from './geminiExtraction';
import { arrancarExtraccionEnCola } from './arrancarExtraccionEnCola';
import { describeSanitization, sanitizeExtractedText } from './sanitizeExtractedText';
import {
    EXTRACTION_TIMEOUT_SECONDS,
    pollBudgetForAccount,
} from './extractionBudget';
import { armExtractionDeadlineGuard, type DeadlineGuard } from './extractionDeadlineGuard';
import { isMarkerOnlyMarkdown } from './indexCoverage';
import { truncateUtf8 } from './truncateUtf8';
import { describeLayoutRepair, repairExtractedLayout } from './repairExtractedLayout';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse');
import { censusOf } from './scriptCensus';
import { modoDeCobro, type ExtractionVersion } from './extractionVersions';
import { salidaCortada } from './partirTanda';
import { leerPaginasDelPdf } from './textoDelPdf';
import { esCopiaDescifrada, prepararPdfDescargado } from './reemplazarPdfCifrado';
import { camposDeMedicion, capaDeTextoPorPagina, medirExtraccion } from './medirExtraccion';
import { randomUUID } from 'crypto';
import { MODEL_VISION } from '../llm/modelCatalog';
import { conAtribucion } from '../llm/atribucionDeConsumo';
import { esGeminiSinSaldo, MENSAJE_SIN_SALDO_PASADA_UNICA } from '../llm/geminiSinSaldo';
import { registrarSinSaldo } from '../llm/estadoDelModelo';
import {
    abrirFicha,
    anotarEncolado,
    cerrarFicha,
    cronometrar,
    preflightDe,
    rutaDeFicha,
    type IntentoDeMotor,
} from './fichaDeCorrida';


// Gemini file size limit is 50MB (per-call upload to the Files API).
// Files larger than this skip Gemini and fall to pdf-parse.
/**
 * Tope de la ruta de visión cuando el libro se lee en UNA sola invocación: es
 * el límite de subir el archivo completo al modelo.
 */
const MAX_GEMINI_FILE_SIZE = 50 * 1024 * 1024;

/**
 * Tope cuando el libro se recorre EN COLA, donde el archivo completo nunca se
 * sube: cada tarea recorta su rango y manda sólo esa rebanada. Medido sobre el
 * fascículo BHQ, 94 MB y 315 páginas: 237 MB de RSS de los 2 GiB disponibles, y
 * una rebanada de 30 páginas de 9,9 MB.
 *
 * Duplica `VISION_MAX_BYTES_EN_COLA` y `PAGINAS_PARA_LA_COLA` de
 * `@dosfilos/domain`, que este paquete no puede importar (ADR-025). Un
 * invariante en las pruebas compara los números.
 */
const MAX_GEMINI_FILE_SIZE_EN_COLA = 300 * 1024 * 1024;

/**
 * Cuánto puede pesar el archivo para que la visión lo lea.
 *
 * Depende de POR DÓNDE va a ir, no sólo de su tamaño. Sin número de páginas se
 * contesta con el tope conservador, que es el comportamiento anterior.
 */
function topeDeVisionPara(pageCount?: number): number {
    if (!pageCount || !Number.isFinite(pageCount)) return MAX_GEMINI_FILE_SIZE;
    return pageCount > BATCH_THRESHOLD_PAGES ? MAX_GEMINI_FILE_SIZE_EN_COLA : MAX_GEMINI_FILE_SIZE;
}
// LlamaParse supports up to 100MB (and we've verified free-tier covers typical theology books)
const MAX_LLAMAPARSE_FILE_SIZE = 100 * 1024 * 1024;

// Get API key from environment
const getApiKey = (): string => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error('GEMINI_API_KEY environment variable not set');
    }
    return apiKey;
};

/**
 * LlamaParse extraction — primary path.
 * Returns structured pages with reliable page numbers, plus the
 * actual credits consumed (NOT page count) so the per-account
 * counter mirrors what LlamaParse actually billed. Cached jobs and
 * some operations cost 0 credits even when pages are returned.
 */
async function extractWithLlamaParse(
    tempFilePath: string,
    resourceId: string,
    apiKey: string,
    maxPollSeconds: number,
): Promise<{ text: string; markdown: string; pageCount: number; creditsUsed: number }> {
    const buffer = fs.readFileSync(tempFilePath);
    const client = new LlamaParseClient(apiKey);

    const result = await client.parseDocument(buffer, `${resourceId}.pdf`, {
        mode: 'fast',
        maxPollSeconds,
        language: 'es',  // Most of the corpus is Spanish; Greek/Hebrew inline survives
        parsingInstruction: 'Preserva con precisión los caracteres griegos (α-ω) y hebreos (א-ת). Mantén la estructura de capítulos, secciones, tablas y notas al pie. No traduzcas términos teológicos ni citas bíblicas.',
    });

    // Trust LlamaParse's own credit count when reported; fall back to
    // page count only when the metadata field is missing (defensive
    // against API changes). Using the API-reported value prevents the
    // counter drift that surfaced in production: our counter incremented
    // by `pages.length` even when LlamaParse charged 0 (cached jobs),
    // making accounts look exhausted while the dashboard had capacity.
    const reportedCredits = result.jobMetadata.job_credits_usage;
    const creditsUsed = typeof reportedCredits === 'number'
        ? reportedCredits
        : result.pages.length;

    console.log(`[LlamaParse] Parsed ${result.pages.length} pages. Credits used: ${reportedCredits ?? '? (fallback to pageCount)'}`);

    const text = pagesToMarkedText(result.pages);
    const markdown = pagesToMarkdown(result.pages);

    // Un resultado con los rótulos de todas las páginas y sin texto
    // entre ellos NO es una extracción exitosa: es una vacía que pesa
    // algo. Pasaba por buena porque el archivo existía —así se indexó
    // Wallace hasta la página 433 de 711—. Se trata como fallo de esta
    // cuenta para que la cascada degrade a Gemini, que es exactamente
    // lo que corresponde cuando el motor primario no trajo texto.
    if (isMarkerOnlyMarkdown(markdown)) {
        throw new Error(
            `LlamaParse devolvió ${result.pages.length} página(s) rotuladas sin texto: extracción vacía`,
        );
    }

    return { text, markdown, pageCount: result.pages.length, creditsUsed };
}

/**
 * Clean up text extracted by pdf-parse
 * Fixes common issues like words stuck together
 *
 * La separación de mayúscula pegada sólo entendía alfabeto latino, así
 * que el griego y el hebreo salían intactos en su daño: el número de
 * versículo pegado a la palabra y la palabra partida por el guion de
 * fin de línea. Eso lo repara `repairExtractedLayout`, que corre ANTES
 * de colapsar los espacios —necesita ver el salto de línea para
 * reconocer el corte—.
 */
function cleanPdfText(text: string): { text: string; repair: ReturnType<typeof repairExtractedLayout>['report'] } {
    const repaired = repairExtractedLayout(text);
    return {
        text: repaired.text
            // Add space between lowercase and uppercase (camelCase words)
            .replace(/([a-záéíóúñ])([A-ZÁÉÍÓÚÑ])/g, '$1 $2')
            // Fix common OCR issues
            .replace(/\s+/g, ' ')  // Multiple spaces to single
            .replace(/\n{3,}/g, '\n\n')  // Multiple newlines to double
            .trim(),
        repair: repaired.report,
    };
}

/**
 * Extract text using pdf-parse (last-resort fallback).
 *
 * Returns `text` with `[PAGE N]` markers AND `markdown` with the
 * `<!-- page: N -->` contract that the indexer expects — so even
 * pdf-parse output is fully auto-indexable. Page boundaries come from:
 *   1. Form-feed characters (`\f`) inserted by pdf-parse between pages
 *      when the source PDF has clean page structure.
 *   2. Equal-segment fallback (text length / numpages) when form-feeds
 *      are missing — citations from these chunks have approximate page
 *      numbers, but a searchable resource with off-by-1 citations beats
 *      "Por procesar" forever.
 */
async function extractWithPdfParse(buffer: Buffer): Promise<{
    text: string;
    markdown: string;
    pageCount: number;
}> {
    // Las páginas vienen de `pdfjs`, no de `pdf-parse`: aquél respeta el
    // renglón y éste encadena los fragmentos sin mirar dónde caen, lo que
    // REVIERTE las palabras hebreas. Medido sobre un léxico de 807 páginas,
    // `pdf-parse` dejaba el 9,8 % de las palabras hebreas rotas y esto deja
    // el 0,1 %. Los límites de página también dejan de ser aproximados: cada
    // página se lee por separado en vez de partir el texto en trozos iguales
    // cuando faltan los saltos de forma.
    const paginas = await leerPaginasDelPdf(buffer);
    const numpages = Math.max(1, paginas.length);
    const pageTexts = paginas.map(p => p.text);

    // Clean each page independently (preserves the per-page structure so
    // line-end / multi-space normalization doesn't bleed across pages).
    const cleaned = pageTexts.map(t => cleanPdfText(t));
    const cleanedPages = cleaned.map(c => c.text);
    const repair = cleaned.reduce(
        (acc, c) => ({
            hyphenJoins: acc.hyphenJoins + c.repair.hyphenJoins,
            digitSplits: acc.digitSplits + c.repair.digitSplits,
        }),
        { hyphenJoins: 0, digitSplits: 0 },
    );
    const resumen = describeLayoutRepair(repair);
    if (resumen) console.log(`🔧 [Extract] maquetación reparada: ${resumen}`);

    const text = cleanedPages.map((p, i) => `[PAGE ${i + 1}]\n${p}`).join('\n\n');
    const markdown = cleanedPages
        .map((p, i) => `<!-- page: ${i + 1} -->\n${p}`)
        .join('\n\n---\n\n');

    return { text, markdown, pageCount: numpages };
}

// Gemini extraction (single-pass + batched) lives in `geminiExtraction.ts`
// so the admin callable `processWithGemini.ts` can share the same code
// path. The output contract is `{ text, markdown, pageCount }`; the
// auto-indexer picks up `extractionVersion: '4.0-gemini-standard'` set
// by callers.



/**
 * Cloud Function: Extract text from PDFs using Gemini or pdf-parse fallback
 * 
 * Triggers when a PDF is uploaded to: users/{userId}/library/{resourceId}/{filename}.pdf
 * - Files < 50MB: Uses Gemini for structured extraction with real page numbers
 * - Files >= 50MB: Falls back to pdf-parse with text cleanup
 */
export const extractPdfWithGemini = onObjectFinalized(
    {
        bucket: 'dosfilosapp.firebasestorage.app',
        region: 'us-central1',
        memory: '2GiB',
        // Storage triggers (`onObjectFinalized`) are capped at 540s by
        // the Firebase platform — the deploy CLI rejects anything
        // higher with "timeouts exceed the maximum allowed for their
        // trigger type". Carson/Moo-class books (50 MB / 790 págs) sit
        // right at this edge; if the cascade hits the cap mid-write the
        // resource can end up zombie.
        //
        // For docs that genuinely need >540s, use the manual
        // `reprocessWithLlamaParse` callable (HTTP trigger, 900s budget)
        // — surfaced via the "Reintentar Premium" button when an
        // upload degrades.
        timeoutSeconds: 540,
        secrets: [
            'GEMINI_API_KEY',
            // Two free-tier LlamaParse accounts at launch:
            //   - `LLAMAPARSE_API_KEY`         → account #1 (preserved from the
            //     legacy single-account env so the existing prod key keeps
            //     working untouched)
            //   - `LLAMAPARSE_API_KEY_FREE_1`  → account #2 (added for
            //     rotation capacity)
            // Both are referenced from docs in the `llamaparseAccounts`
            // Firestore collection via the `apiKeySecretEnv` field. To scale
            // beyond 2 accounts, add the new secret name here and in
            // `reprocessWithLlamaParse.ts`, then create the matching account
            // doc in Firestore.
            'LLAMAPARSE_API_KEY',
            'LLAMAPARSE_API_KEY_FREE_1',
        ],
    },
    async (event) => {
        const db = getFirestore();
        const storage = getStorage();
        const filePath = event.data.name;
        const contentType = event.data.contentType;
        // Reloj de la invocación. Lo leen el presupuesto de espera por
        // cuenta y los registros: sin él, «cuánto queda» es una
        // suposición.
        const invocationStartedAt = Date.now();
        const elapsedSeconds = () => (Date.now() - invocationStartedAt) / 1000;
        let deadlineGuard: DeadlineGuard | null = null;
        // La ficha de esta corrida. Se abre cuando el recurso aparece; hasta
        // entonces no hay de qué libro hablar.
        const runId = randomUUID();
        let fichaAbierta = false;
        const motores: IntentoDeMotor[] = [];

        console.log(`📄 [Extract] Processing file: ${filePath}`);

        // Only process PDFs in library folder
        if (!filePath || !contentType?.includes('pdf')) {
            console.log('Skipping: Not a PDF file');
            return;
        }

        // Check if it's in the library path
        const libraryPathMatch = filePath.match(/^users\/([^/]+)\/library\/([^/]+)\//);
        if (!libraryPathMatch) {
            console.log('Skipping: Not in library path');
            return;
        }

        const userId = libraryPathMatch[1];
        const resourceId = libraryPathMatch[2];

        // La copia descifrada la escribimos nosotros, más abajo, mientras ya
        // se extrae el libro: su llegada no es una subida nueva.
        if (esCopiaDescifrada(event.data.metadata)) {
            console.log(`🔓 [Extract] ${filePath}: copia descifrada por la extracción en curso; no se extrae otra vez`);
            return;
        }

        console.log(`📚 [Extract] Processing for user: ${userId}, resource: ${resourceId}`);

        try {
            // Wait for document to exist (may be created shortly after upload)
            let resourceDoc;
            const resourceRef = db.collection('library_resources').doc(resourceId);
            const maxRetries = 5;
            const retryDelayMs = 3000;

            for (let attempt = 1; attempt <= maxRetries; attempt++) {
                resourceDoc = await resourceRef.get();
                if (resourceDoc.exists) {
                    console.log(`✅ [Extract] Document found on attempt ${attempt}`);
                    break;
                }
                console.log(`⏳ [Extract] Document not found (attempt ${attempt}/${maxRetries}), waiting ${retryDelayMs}ms...`);
                if (attempt < maxRetries) {
                    await new Promise(resolve => setTimeout(resolve, retryDelayMs));
                }
            }

            if (!resourceDoc || !resourceDoc.exists) {
                console.log(`⚠️ [Extract] Resource document ${resourceId} not found after ${maxRetries} attempts`);
                return;
            }


            await abrirFicha(db, {
                runId,
                resourceId,
                userId,
                path: 'upload',
                fileBytes: Number(event.data.size) || undefined,
                requestedMode: resourceDoc.data()?.requestedExtractionMode,
                preflight: preflightDe(resourceDoc.data()?.preflight),
            });
            fichaAbierta = true;

            // Acceso esencial (relanzamiento, fase 2): subir y leer libros nuevos
            // se pausa (salvo con páginas de un paquete comprado aparte). El
            // navegador ya lo frena; esto cubre una subida directa.
            const cuenta = (await db.collection('users').doc(userId).get()).data();
            if (derechoEfectivo(cuenta ?? null, new Date()).situacion === 'esencial' && saldoDePaquete(cuenta, 'paginas') <= 0) {
                console.log(`⏸️ [Extract] ${resourceId}: cuenta en acceso esencial; no se extrae`);
                await resourceRef.update({
                    textExtractionStatus: 'failed',
                    extractionError: 'Elige un plan para volver a leer libros nuevos.',
                    extractionFailureReason: 'funcion-pausada',
                    extractionAttemptedAt: new Date(),
                    updatedAt: new Date(),
                });
                await cerrarFicha(db, runId, { outcome: 'failed', reason: 'funcion-pausada', engines: motores });
                return;
            }

            // Update status to processing.
            // `processingStartedAt` is the wall-clock anchor the UI uses
            // to render "Procesando hace 4m 23s" without depending on
            // when the user opened the page. Server-stamped via
            // serverTimestamp() so client clock skew can't make the
            // elapsed time go negative or jitter.
            await resourceRef.update({
                textExtractionStatus: 'processing',
                processingStartedAt: FieldValue.serverTimestamp(),
                // El avance de una cadena anterior ya no describe esta
                // corrida: si quedara y esta fallara, «Reanudar» retomaría
                // una lectura que el usuario ya dejó.
                extractionProgress: FieldValue.delete(),
                updatedAt: new Date(),
            });
            console.log(`🔄 [Extract] Set status to 'processing' for resource ${resourceId}`);

            // A partir de acá la invocación puede morir de vieja, y a esa
            // muerte no se le pone `catch`. El guardia deja el motivo
            // escrito mientras todavía hay proceso para escribirlo; si la
            // extracción termina bien después, su escritura lo pisa.
            deadlineGuard = armExtractionDeadlineGuard(async () => {
                console.error(`⏱️ [Extract] Tiempo agotado para ${resourceId}; se marca 'failed' antes de que la plataforma corte`);
                await resourceRef.update({
                    textExtractionStatus: 'failed',
                    extractionError: `La extracción superó el tiempo máximo de ${EXTRACTION_TIMEOUT_SECONDS} s. Reintenta con Premium, que dispone de más tiempo.`,
                    extractionFailureReason: 'timeout',
                    extractionAttemptedAt: new Date(),
                    updatedAt: new Date(),
                });
                await cerrarFicha(db, runId, { outcome: 'failed', reason: 'timeout', engines: motores });
            });

            // Download PDF to temp file
            const bucket = storage.bucket(event.data.bucket);
            const file = bucket.file(filePath);
            const tempFilePath = path.join(os.tmpdir(), `${resourceId}.pdf`);

            await file.download({ destination: tempFilePath });
            // Un PDF con cifrado de permisos se descifra acá, una vez, y
            // reemplaza al de Storage: la cola por rangos lo vuelve a bajar.
            await prepararPdfDescargado(file, tempFilePath);
            const stats = fs.statSync(tempFilePath);
            const fileSizeMB = stats.size / 1024 / 1024;
            console.log(`📥 [Extract] Downloaded file: ${fileSizeMB.toFixed(2)} MB`);

            // Pre-read the PDF page count cheaply with pdf-parse so the
            // Gemini path can detect silent truncation (returning fewer
            // pages than the source has). This 1-2s up-front read is
            // worth it: without the ground truth, Gemini's "I returned
            // 40 pages" looks like a complete extraction even when the
            // source has 378 pages. Failing fast lets the cascade
            // degrade to pdf-parse, which delivers ALL the content.
            let expectedPageCount: number | undefined;
            try {
                const buf = fs.readFileSync(tempFilePath);
                const meta = await pdfParse(buf);
                expectedPageCount = meta.numpages;
                console.log(`📐 [Extract] PDF has ${expectedPageCount} page(s) per pdf-parse`);
            } catch (metaErr: any) {
                console.warn(`⚠️ [Extract] pdf-parse pre-read failed (continuing without page count): ${metaErr?.message ?? metaErr}`);
            }

            // Definite-assignment: the cascade below always assigns these
            // — either via a successful LlamaParse account, the Gemini
            // fallback, or the pdf-parse last resort. TS can't narrow
            // through the for-loop so we mark them definite to avoid
            // forced sentinel values.
            let extractedText!: string;
            let pageCount!: number;
            let extractionVersion!: ExtractionVersion;
            /**
             * Tamaño de tanda que la extracción por visión midió para ESTE
             * libro. Se guarda para que una reextracción arranque calibrada.
             * Queda `undefined` cuando el documento no fue por ese camino.
             */
            let paginasPorTanda: number | undefined;
            let structuredMarkdown: string | null = null;

            // Honor the user's choice when they explicitly picked a tier
            // at upload time. Field is optional — when absent, fall back
            // to the legacy "premium-first cascade" so existing uploads
            // and any non-form code paths keep behaving as before.
            //
            //   'standard' → skip LlamaParse entirely. Goes straight to
            //                Gemini → pdf-parse. Debits standard pages.
            //   'premium'  → cascade as today. Debits premium when
            //                LlamaParse runs successfully; standard when
            //                it falls back.
            const requestedMode = resourceDoc.data()?.requestedExtractionMode as 'standard' | 'premium' | undefined;
            const userOptedOutOfPremium = requestedMode === 'standard';
            // Premium sin saldo pasa a Estándar antes de llamar a LlamaParse:
            // el cobro va después de extraer y no tiene piso (`saldoPremium`).
            const revisionPremium = userOptedOutOfPremium
                ? null
                : await revisarSaldoPremium(userId, expectedPageCount);
            const premiumSinSaldo = revisionPremium !== null && !revisionPremium.alcanza;
            if (premiumSinSaldo) {
                console.warn(`💳 [Extract] Saldo premium insuficiente para ${resourceId} (${revisionPremium.saldo} de ${expectedPageCount ?? '?'} páginas); se extrae en Estándar`);
            }
            const saltarPremium = userOptedOutOfPremium || premiumSinSaldo;

            // Resolve every eligible LlamaParse account upfront so the
            // cascade can iterate them on per-account failure (rate limit,
            // queue timeout, account-side error) before degrading to
            // Gemini. Empty list when user opted into Standard, file
            // exceeds LlamaParse's 100 MB cap, or no account is configured.
            let llamaAccounts: SelectedLlamaParseAccount[] = [];
            if (!saltarPremium && stats.size <= MAX_LLAMAPARSE_FILE_SIZE) {
                try {
                    llamaAccounts = await selectAllLlamaParseAccounts();
                } catch (selectErr: any) {
                    console.warn(`⚠️ [Extract] LlamaParse account lookup failed: ${selectErr.message}`);
                }
            } else if (saltarPremium) {
                console.log(`📄 [Extract] ${premiumSinSaldo ? 'Sin saldo premium' : 'User opted for STANDARD'}; skipping LlamaParse for resource ${resourceId}`);
            }
            const canUseLlamaParse = llamaAccounts.length > 0;

            /**
             * Manda el libro a la cola y corta este disparador, si corresponde.
             *
             * DECLARADO UNA VEZ Y USADO EN LOS DOS SITIOS que llaman a visión.
             * Antes había dos llamadas a `extractWithGemini` —la degradación
             * tras fallar LlamaParse y el camino directo— y sólo una tenía el
             * encolado. Sasson entró por la otra, extrajo en línea y murió a
             * los 540 s exactamente como antes del cambio.
             *
             * Este disparador tiene 540 s de tope duro por plataforma y un
             * libro largo no entra: cada rango en su propia invocación quita
             * ese techo.
             *
             * Se DESARMA el guardia de plazo antes de salir. Si no, marcaría
             * `failed` un trabajo que está avanzando bien en otro lado — y ese
             * estado falso es peor que no tener guardia.
             */
            const intentarEncolar = async (forzar = false): Promise<boolean> => {
                if (!expectedPageCount) return false;
                if (!forzar && expectedPageCount <= BATCH_THRESHOLD_PAGES) return false;
                const encolado = await arrancarExtraccionEnCola(
                    resourceRef, resourceId, expectedPageCount,
                    typeof resourceDoc.data()?.paginasPorTanda === 'number'
                        ? resourceDoc.data()!.paginasPorTanda as number
                        : undefined,
                    // La cadena sigue la MISMA ficha: su costo y su desenlace
                    // son los de esta subida, no los de otra corrida.
                    runId,
                );
                // Si no se pudo encolar, se extrae acá mismo como antes: la
                // cola quita el techo pero no puede ser un punto único de fallo.
                if (!encolado) return false;

                // La cola termina en `extractRangeTask`, que no escribe avisos:
                // el de «sin saldo premium» queda escrito desde ya.
                if (premiumSinSaldo) {
                    await resourceRef.update({ extractionWarning: avisoSinSaldoPremium(revisionPremium.saldo, expectedPageCount, false) });
                }
                motores.push({ engine: 'gemini-queue', outcome: 'queued', ms: 0 });
                await anotarEncolado(db, runId, motores, expectedPageCount);

                deadlineGuard?.disarm();
                try { fs.unlinkSync(tempFilePath); } catch { /* el temporal ya no importa */ }
                console.log(
                    `⛓️ [Extract] ${resourceId}: ${expectedPageCount} páginas en cola; este disparador termina acá`,
                );
                return true;
            };
            /**
             * Una pasada única que se cortó por falta de salida no significa
             * que el libro no se pueda leer por imágenes: significa que no
             * ENTRA en una respuesta. Caso real, 2026-09-29: una gramática
             * hebrea de 78 páginas —bajo el umbral de la cola, por eso fue en
             * una pasada— se cortó a los 4 min 38 s y cayó a la capa de texto,
             * que traía las vocales despegadas. La cola lee de a rangos
             * calibrados y no tiene ese techo.
             *
             * Sólo por corte. Cualquier otro fallo sigue cayendo a la capa de
             * texto como antes: encolar un libro que el modelo no puede leer
             * gastaría otra vez lo mismo para fallar igual.
             */
            const rescatarEnCola = async (err: unknown): Promise<boolean> => {
                if (!salidaCortada(err)) return false;
                console.warn(`✂️ [Extract] ${resourceId}: la pasada única se cortó; se sigue en cola en vez de caer a la capa de texto`);
                return intentarEncolar(true);
            };

            // Track which account ultimately succeeded so we can record
            // its usage after the cascade finishes. Also collected for
            // structured-failure debugging.
            let llamaSucceededOn: SelectedLlamaParseAccount | null = null;
            // Actual credits LlamaParse charged for the successful job
            // (NOT page count — see comment in extractWithLlamaParse).
            let llamaCreditsUsed = 0;
            const llamaErrors: Array<{ account: string; error: string }> = [];

            // Extraction priority:
            //   1. LlamaParse (primary) — best structure/page preservation.
            //      Tries every eligible account before degrading.
            //   2. Gemini 2.5 Flash (fallback) — reliable text extraction.
            //   3. pdf-parse (last resort) — local, free, basic.
            if (canUseLlamaParse) {
                for (const [index, account] of llamaAccounts.entries()) {
                    // El presupuesto se calcula acá, contra lo que la
                    // invocación ya gastó, y no como constante: la
                    // descarga del PDF y la lectura previa de páginas ya
                    // consumieron tiempo, y el fallback de Gemini
                    // necesita quedar alcanzable.
                    const pollSeconds = pollBudgetForAccount({
                        elapsedSeconds: elapsedSeconds(),
                        accountsRemaining: llamaAccounts.length - index,
                    });
                    const intento = cronometrar('llamaparse', account.accountId);
                    if (pollSeconds === 0) {
                        motores.push(intento('skipped', 'sin presupuesto de tiempo restante'));
                        console.warn(
                            `⏱️ [Extract] Sin tiempo para la cuenta ${account.accountId} (${Math.round(elapsedSeconds())}s gastados de ${EXTRACTION_TIMEOUT_SECONDS}s); se baja al fallback con aire`,
                        );
                        llamaErrors.push({ account: account.accountId, error: 'sin presupuesto de tiempo restante' });
                        break;
                    }
                    console.log(`🦙 [Extract] Trying LlamaParse account ${account.accountId} (${account.availableCredits} credits available, ${pollSeconds}s de espera)`);
                    try {
                        const result = await extractWithLlamaParse(tempFilePath, resourceId, account.apiKey, pollSeconds);
                        extractedText = result.text;
                        pageCount = result.pageCount;
                        structuredMarkdown = result.markdown;
                        extractionVersion = '3.0-llamaparse';
                        llamaSucceededOn = account;
                        llamaCreditsUsed = result.creditsUsed;
                        motores.push(intento('ok'));
                        break; // Success — stop trying other accounts.
                    } catch (llamaError: any) {
                        const msg = llamaError?.message ?? String(llamaError);
                        motores.push(intento('error', msg));
                        console.warn(`⚠️ [Extract] LlamaParse account ${account.accountId} failed: ${msg}`);
                        llamaErrors.push({ account: account.accountId, error: msg });
                        // Loop continues — try next account.
                    }
                }

                if (llamaSucceededOn) {
                    // Record actual credits consumed (from LlamaParse's
                    // jobMetadata) — not page count. Cached jobs report
                    // 0 credits even when pages > 0; using page count
                    // there inflates our counter and eventually makes
                    // accounts look exhausted while the dashboard shows
                    // capacity remaining (the bug that broke Carson/Moo
                    // routing on 2026-05-03).
                    try {
                        if (llamaCreditsUsed > 0) {
                            await recordLlamaParseUsage(llamaSucceededOn.accountId, llamaCreditsUsed);
                        } else {
                            console.log(`💰 [Extract] LlamaParse charged 0 credits (cached/free); skipping counter update`);
                        }
                    } catch (usageErr: any) {
                        console.warn(`[Extract] Account usage update skipped: ${usageErr.message}`);
                    }
                } else {
                    // Every LlamaParse account failed. Degrade to Gemini
                    // (or pdf-parse if Gemini can't handle the size).
                    console.warn(
                        `⚠️ [Extract] All ${llamaAccounts.length} LlamaParse account(s) failed; falling back to Gemini. Errors: ${JSON.stringify(llamaErrors)}`,
                    );
                    if (stats.size <= topeDeVisionPara(expectedPageCount)) {
                        // Batched extraction (router inside extractWithGemini)
                        // handles long page counts by splitting into chunks,
                        // so we no longer need the 12MB heuristic that used
                        // to bail out for text-heavy commentaries.
                        //
                        // Este camino es el MÁS apretado de los dos: llegar
                        // hasta acá significa que LlamaParse ya se comió su
                        // parte del presupuesto. Medido el 12-09-2026 con
                        // Sasson: sus dos cuentas agotaron 370 s de los 540, y
                        // a la visión le quedaron 130. Encolar no es una
                        // optimización acá, es la única forma de terminar.
                        if (await intentarEncolar()) return;

                        const intentoGemini = cronometrar('gemini');
                        try {
                            const result = await conAtribucion(rutaDeFicha(runId), () =>
                                extractWithGemini(tempFilePath, resourceId, getApiKey(), expectedPageCount, { userId }));
                            motores.push(intentoGemini('ok'));
                            extractedText = result.text;
                            pageCount = result.pageCount;
                            structuredMarkdown = result.markdown;
                            paginasPorTanda = result.paginasPorTanda;
                            extractionVersion = '4.0-gemini-standard';
                        } catch (geminiError) {
                            motores.push(intentoGemini('error', geminiError));
                            if (esGeminiSinSaldo(geminiError)) throw geminiError; // sin saldo: no caer a la capa de texto; el catch de afuera marca y avisa
                            if (await rescatarEnCola(geminiError)) return;
                            console.warn(`⚠️ [Extract] Gemini also failed, using pdf-parse:`, geminiError);
                            const buffer = fs.readFileSync(tempFilePath);
                            const intentoPdfjs = cronometrar('pdfjs');
                            const result = await extractWithPdfParse(buffer);
                            motores.push(intentoPdfjs('ok'));
                            extractedText = result.text;
                            pageCount = result.pageCount;
                            structuredMarkdown = result.markdown;
                            extractionVersion = '7.0-pdfjs-lineas';
                        }
                    } else {
                        // >50MB exceeds Gemini Files API per-file cap.
                        // Could be revisited later by chunking the source
                        // PDF before upload — but that's a follow-up.
                        console.log(
                            `📄 [Extract] Skipping Gemini fallback (${(stats.size / 1024 / 1024).toFixed(1)} MB > 50MB Gemini cap); going straight to pdf-parse`,
                        );
                        const buffer = fs.readFileSync(tempFilePath);
                        const intentoPdfjs = cronometrar('pdfjs');
                        const result = await extractWithPdfParse(buffer);
                        motores.push(intentoPdfjs('ok'));
                        extractedText = result.text;
                        pageCount = result.pageCount;
                        structuredMarkdown = result.markdown;
                        extractionVersion = '7.0-pdfjs-lineas';
                    }
                }
            } else if (stats.size <= topeDeVisionPara(expectedPageCount)) {
                // No LlamaParse path AND file fits Gemini's 50MB cap.
                // Batched extraction now handles long page counts by
                // splitting, so the old 12MB heuristic is gone.
                console.log(`🤖 [Extract] Using Gemini (${premiumSinSaldo ? 'sin saldo premium' : userOptedOutOfPremium ? 'user opted standard' : 'no LlamaParse key'})`);

                if (await intentarEncolar()) return;

                const intentoGemini = cronometrar('gemini');
                try {
                    const result = await conAtribucion(rutaDeFicha(runId), () =>
                        extractWithGemini(tempFilePath, resourceId, getApiKey(), expectedPageCount, { userId }));
                    motores.push(intentoGemini('ok'));
                    extractedText = result.text;
                    pageCount = result.pageCount;
                    structuredMarkdown = result.markdown;
                    paginasPorTanda = result.paginasPorTanda;
                    extractionVersion = '4.0-gemini-standard';
                } catch (geminiError) {
                    motores.push(intentoGemini('error', geminiError));
                    if (esGeminiSinSaldo(geminiError)) throw geminiError; // sin saldo: no caer a la capa de texto; el catch de afuera marca y avisa
                    if (await rescatarEnCola(geminiError)) return;
                    console.warn(`⚠️ [Extract] Gemini failed, falling back to pdf-parse:`, geminiError);
                    const buffer = fs.readFileSync(tempFilePath);
                    const intentoPdfjs = cronometrar('pdfjs');
                    const result = await extractWithPdfParse(buffer);
                    motores.push(intentoPdfjs('ok'));
                    extractedText = result.text;
                    pageCount = result.pageCount;
                    structuredMarkdown = result.markdown;
                    extractionVersion = '7.0-pdfjs-lineas';
                }
            } else {
                console.log(`📄 [Extract] Using pdf-parse (file > 100MB or no LlamaParse)`);
                const buffer = fs.readFileSync(tempFilePath);
                const intentoPdfjs = cronometrar('pdfjs');
                const result = await extractWithPdfParse(buffer);
                motores.push(intentoPdfjs('ok'));
                extractedText = result.text;
                pageCount = result.pageCount;
                structuredMarkdown = result.markdown;
                extractionVersion = '7.0-pdfjs-lineas';
            }

            const usedGemini = extractionVersion === '4.0-gemini-standard' || extractionVersion === '2.0-gemini';
            const usedLlamaParse = extractionVersion === '3.0-llamaparse';

            // Saneamiento en el borde de escritura: lo que sale de un PDF de
            // tercero no es texto confiable. Se limpia ACÁ, antes de truncar y
            // antes de guardar, para que ni Firestore ni el `structured.md` de
            // Storage lleguen a contener invisibles — el indexador vuelve a
            // sanear como segunda línea, pero el archivo en reposo ya queda
            // limpio y auditable.
            const textSan = sanitizeExtractedText(extractedText);
            extractedText = textSan.text;
            const textSanSummary = describeSanitization(textSan.report);
            if (textSanSummary) console.log(`🧼 [Extract] textContent: ${textSanSummary}`);

            if (structuredMarkdown) {
                const mdSan = sanitizeExtractedText(structuredMarkdown);
                structuredMarkdown = mdSan.text;
                const mdSanSummary = describeSanitization(mdSan.report);
                if (mdSanSummary) console.log(`🧼 [Extract] structured.md: ${mdSanSummary}`);
            }

            console.log(`📝 [Extract] Extracted ${extractedText.length} characters / ${Buffer.byteLength(extractedText, 'utf8')} bytes from ${pageCount} pages`);

            // Firestore caps each document at 1,048,576 bytes (1 MiB).
            // Truncate textContent BY BYTES (not characters) to stay
            // safely under the cap. The previous code used
            // `substring(0, MAX_BYTES)` which slices by char count —
            // safe for ASCII but catastrophic for Greek/Hebrew (1 char
            // ≈ 2 bytes UTF-8) where 900K chars becomes ~1.8 MB and
            // Firestore rejects the whole write with INVALID_ARGUMENT.
            // For NTG28 (1020p of dense Greek) this killed the entire
            // extraction.
            //
            // Headroom: the cap is 1,048,576 bytes for the WHOLE doc.
            // Title/author/metadata/etc add ~5-20 KB, so MAX 800K bytes
            // for textContent leaves ~250 KB of safety margin. The
            // full content is also persisted to `structuredContentUrl`
            // in Cloud Storage (no size limit) — textContent in
            // Firestore is just for legacy reads + quick previews.
            const MAX_TEXT_BYTES = 800_000;
            const textBytes = Buffer.byteLength(extractedText, 'utf8');
            let finalText = extractedText;
            let wasTruncated = false;

            if (textBytes > MAX_TEXT_BYTES) {
                console.log(`⚠️ [Extract] Text too large (${textBytes} bytes), truncating to ${MAX_TEXT_BYTES} bytes...`);
                finalText = truncateUtf8(extractedText, MAX_TEXT_BYTES);
                wasTruncated = true;
                console.log(`✂️  [Extract] Truncated to ${Buffer.byteLength(finalText, 'utf8')} bytes`);
            }

            // If structured Markdown is available (LlamaParse), store it in Storage
            // so it doesn't hit Firestore's 1MB limit and is available for Phase 2 chunking.
            let structuredContentUrl: string | null = null;
            if (structuredMarkdown) {
                try {
                    const mdPath = `users/${userId}/library/${resourceId}/structured.md`;
                    const mdFile = bucket.file(mdPath);
                    await mdFile.save(structuredMarkdown, {
                        contentType: 'text/markdown; charset=utf-8',
                        metadata: { resourceId, extractionVersion },
                    });
                    structuredContentUrl = `gs://${event.data.bucket}/${mdPath}`;
                    console.log(`📦 [Extract] Stored structured Markdown at ${structuredContentUrl}`);
                } catch (mdErr) {
                    console.warn(`⚠️ [Extract] Failed to store structured Markdown:`, mdErr);
                }
            }

            // Compute a user-facing warning when the actual extraction
            // tier is below what the user explicitly requested. This is
            // what the UI surfaces in the engine-badge tooltip so the
            // user understands why their Premium upload ended up on
            // Standard or Basic — and can decide whether to reprocess.
            //
            // Examples written to Firestore:
            //   - "Premium falló en 2 cuenta(s); usamos Estándar (Gemini)."
            //   - "Premium falló y archivo >12MB; usamos Básico (pdf-parse)."
            //   - "Estándar falló; usamos Básico (pdf-parse)."
            //
            // Always cleared (set to null) on success-at-requested-tier
            // so a successful reprocess removes any stale warning.
            let extractionWarning: string | null = null;
            if (premiumSinSaldo && extractionVersion !== '3.0-llamaparse') {
                extractionWarning = avisoSinSaldoPremium(revisionPremium.saldo, expectedPageCount, extractionVersion === '7.0-pdfjs-lineas');
            } else if (requestedMode === 'premium' && extractionVersion !== '3.0-llamaparse') {
                const accountSummary = llamaErrors.length > 0
                    ? `Premium falló en ${llamaErrors.length} cuenta(s)`
                    : 'Premium no estuvo disponible';
                if (extractionVersion === '4.0-gemini-standard' || extractionVersion === '2.0-gemini') {
                    extractionWarning = `${accountSummary}; usamos Estándar (Gemini).`;
                } else if (extractionVersion === '7.0-pdfjs-lineas') {
                    extractionWarning = `${accountSummary} y Gemini tampoco pudo procesar; usamos Básico (pdf-parse) sin cobro. Reprocesa con Premium para mejor calidad.`;
                }
            } else if (requestedMode === 'standard' && extractionVersion === '7.0-pdfjs-lineas') {
                extractionWarning = 'Gemini falló; usamos Básico (pdf-parse) sin cobro. Considera reprocesar.';
            }
            // Note: requestedMode === undefined (legacy uploads) gets no
            // warning — we don't know what they asked for.

            // Lo que faltó, medido contra el PDF y no contra lo que el
            // extractor dice haber devuelto (auditoría de la biblioteca,
            // 2026-10-15). La capa de texto distingue una página en blanco de
            // una que el extractor dejó vacía.
            // Por la capa de texto (`7.0-pdfjs-lineas`) la extracción ES la
            // capa: leerla otra vez no agrega nada y duplica el costo en los
            // PDF más grandes.
            const capa = extractionVersion === '7.0-pdfjs-lineas' ? null : await capaDeTextoPorPagina(tempFilePath, 30_000);
            const medicion = medirExtraccion(
                structuredMarkdown ?? extractedText,
                expectedPageCount ?? capa?.length ?? null,
                capa,
                extractedText,
            );

            // Update Firestore document with extracted text and ready status
            const updateData: Record<string, any> = {
                ...camposDeMedicion(medicion, FieldValue.delete()),
                textContent: finalText,
                textExtractionStatus: 'ready',
                extractedAt: new Date(),
                pageCount,
                characterCount: extractedText.length,
                extractedWithGemini: usedGemini,
                extractedWithLlamaParse: usedLlamaParse,
                extractionVersion,
                extractionWarning, // null clears any prior warning on a clean reprocess
                // Y el motivo del fallo ANTERIOR también se limpia. El guardia
                // de plazo escribe `failed` más su motivo veinte segundos antes
                // del tope, contando con que una extracción que termine bien
                // después lo pise; pisaba sólo el estado. Barrick quedó `ready`
                // con 170 páginas y arrastrando «superó el tiempo máximo»: un
                // recurso sano con cara de fallido, que es la mentira a medias
                // que este archivo lleva media vida corrigiendo.
                extractionError: null,
                extractionFailureReason: null,
                // Qué modelo leyó las páginas. Existe para poder encontrar después
                // los libros que leyó un modelo peor —los hebreos leídos con 2.5
                // Flash traen vocales cambiadas— y reprocesarlos.
                extractionModel: usedGemini ? MODEL_VISION : null,
                // Censo de escrituras del texto COMPLETO. Se cuenta acá y no
                // después porque `textContent` se guarda truncado a 800 KB por
                // el límite de Firestore: contarlo luego daría otro número.
                // Quien juzga si la extracción sirve es el dominio.
                scriptCensus: censusOf(extractedText),
                needsReindex: true,
                wasTruncated,
                updatedAt: new Date()
            };
            if (structuredContentUrl) updateData.structuredContentUrl = structuredContentUrl;
            // Sólo lo produce la ruta batcheada por visión. Si esta extracción
            // fue por otro camino no se escribe, para no pisar con `undefined`
            // una medición que sigue valiendo.
            if (paginasPorTanda) updateData.paginasPorTanda = paginasPorTanda;

            await resourceRef.update(updateData);
            console.log(`✅ [Extract] Updated resource ${resourceId} (${extractionVersion}, status: ready)`);

            await cerrarFicha(db, runId, {
                outcome: 'ready',
                extractionVersion,
                model: usedGemini ? MODEL_VISION : undefined,
                pagesExpected: expectedPageCount,
                pagesEmitted: pageCount,
                text: extractedText,
                sanitizer: textSan.report,
                llamaParseCredits: usedLlamaParse ? llamaCreditsUsed : undefined,
                engines: motores,
            });

            // Se descuenta según el motor que DE VERDAD produjo el texto: el
            // usuario paga lo que recibió, y la capa de texto —a la que sólo
            // se llega cuando el motor pedido falló— no cobra. La regla vive
            // en `modoDeCobro`, junto a las versiones.
            //
            // No fatal: si el descuento falla se registra y se sigue. La
            // extracción ya salió bien.
            const debitMode = modoDeCobro(extractionVersion);
            if (!debitMode) {
                console.log(`💳 [Extract] Sin cobro para ${userId.substring(0, 8)}... — ${extractionVersion} no tiene costo de proveedor`);
            } else {
                try {
                    await consumePagesAdmin(userId, debitMode, pageCount);
                    console.log(`💳 [Extract] Debited ${pageCount} ${debitMode} pages from user ${userId.substring(0, 8)}...`);
                } catch (debitErr) {
                    console.warn(`⚠️ [Extract] Balance debit failed (non-fatal):`, debitErr);
                }
            }

            // Increment the user's monthly pagesProcessed counter. Server-side so the
            // client can't understate usage. Best-effort — logs but doesn't fail the
            // extraction if the counter update errors.
            try {
                const now = new Date();
                const periodKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
                const counterRef = db.doc(`users/${userId}/usage_counters/${periodKey}`);
                await counterRef.set({
                    userId,
                    periodKey,
                    pagesProcessed: FieldValue.increment(pageCount),
                    docsUploadedThisMonth: FieldValue.increment(1),
                    lastEventAt: now,
                }, { merge: true });
                const counterSnap = await counterRef.get();
                if (!counterSnap.data()?.firstEventAt) {
                    await counterRef.set({ firstEventAt: now }, { merge: true });
                }
                console.log(`📊 [Extract] Incremented usage: +${pageCount} pages, +1 doc for user ${userId.substring(0, 8)}...`);
            } catch (counterErr) {
                console.warn(`⚠️ [Extract] Failed to update usage counter:`, counterErr);
            }

            // Cleanup temp file
            fs.unlinkSync(tempFilePath);
            console.log(`🧹 [Extract] Cleanup complete`);

        } catch (error) {
            console.error(`❌ [Extract] Error extracting text:`, error);

            // Sin saldo en la cuenta del modelo el problema es nuestro: el usuario
            // lo lee dicho así, y el operador recibe el aviso. No hay rangos que
            // reanudar en esta pasada única; se vuelve a procesar.
            const sinSaldo = esGeminiSinSaldo(error);
            if (sinSaldo) await registrarSinSaldo(db, 'extraccion');
            try {
                const resourceRef = db.collection('library_resources').doc(resourceId);
                await resourceRef.update({
                    textExtractionStatus: 'failed',
                    extractionError: sinSaldo
                        ? MENSAJE_SIN_SALDO_PASADA_UNICA
                        : error instanceof Error ? error.message : 'Unknown error',
                    extractionFailureReason: sinSaldo ? 'sin-saldo' : 'error',
                    extractionAttemptedAt: new Date(),
                    updatedAt: new Date()
                });
                console.log(`❌ [Extract] Set status to 'failed' for resource ${resourceId}`);
            } catch (updateError) {
                console.error('Failed to update error status:', updateError);
            }
            if (fichaAbierta) {
                await cerrarFicha(db, runId, { outcome: 'failed', reason: String(error instanceof Error ? error.message : error), engines: motores });
            }

            throw error;
        } finally {
            deadlineGuard?.disarm();
        }
    }
);
