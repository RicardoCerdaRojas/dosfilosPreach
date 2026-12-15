import { revisarPausaDelEsencial } from './pausaDelEsencial';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { appCheckCallableOptions } from '../config/appCheckOptions';
import { GoogleGenAI, HarmBlockThreshold, HarmCategory, type GenerateContentConfig } from '@google/genai';
import { textoDeGemini } from './textoDeGemini';
import { OpenAiLlmClient } from './OpenAiLlmClient';
import { AnthropicLlmClient } from './AnthropicLlmClient';
import { rutaCompatible, rutaPara } from './ruteoDeModelos';
import { GeminiLlmClient } from './GeminiLlmClient';
import { recordLlmUsage } from './llmUsageRecorder';
import { conRespaldoSinRazonamiento, configDeRazonamiento } from './razonamiento';
import { LLM_PRICING } from './llmCost';
import { consumeRateLimitToken } from '../shared/rateLimit';
import { cobrarLlamadaDeExegesis } from '../exegesis/cobroDeExegesis';
import { devolverPorServicioSinSaldo } from '../exegesis/reservasDeExegesis';
import { readBudgetConfig } from './llmBudget';
import { MODEL_FAST } from './modelCatalog';
import { withGeminiRetry } from './geminiRetry';
import { esGeminiSinSaldo, MENSAJE_SIN_SALDO_ASISTENTE, CODIGO_SIN_SALDO } from './geminiSinSaldo';
import { registrarSinSaldo } from './estadoDelModelo';

/**
 * Proxy de LLM para las superficies que hoy llaman al modelo DESDE EL NAVEGADOR
 * con la clave de Gemini del bundle — una credencial que gasta dinero y que cualquiera
 * puede leer del bundle.
 *
 * QUÉ CAMBIA, exactamente:
 *
 *   ANTES  navegador → [clave pública] → Gemini
 *          cualquiera en internet · sin límite · sin atribución · sin medición
 *
 *   AHORA  navegador → callable (auth + App Check) → Gemini
 *          solo usuarios de la app · rate-limit por uid · medido por usuario
 *
 * LO QUE ESTE PROXY **NO** RESUELVE, dicho en voz alta: el prompt lo sigue
 * armando el cliente, así que un usuario autenticado puede pedirle al modelo lo
 * que quiera con la cuota del proyecto. Es un techo mucho más bajo que el de hoy
 * (autenticado, atribuido, limitado y revocable), pero no es el diseño final: ese
 * es un callable por feature con el prompt en el servidor, que se hará cuando
 * cada superficie se toque. Esto cierra la hemorragia primero.
 *
 * Guardas: allowlist de features y de modelos, tope de tamaño de prompt y de
 * salida, y rate-limit por usuario.
 */

/**
 * Features autorizadas. Es allowlist y no texto libre para que el panel de costos
 * tenga cortes estables y para que un cliente manipulado no invente etiquetas que
 * ensucien la contabilidad.
 */
/**
 * Umbrales de seguridad explícitos que la ruta directa del generador de sermones
 * traía escritos. Se preservan tal cual: cambiar el filtrado del modelo de
 * refilón, dentro de una migración de infraestructura, sería un cambio de
 * comportamiento que nadie vería en el diff.
 */
const STANDARD_SAFETY = [
    HarmCategory.HARM_CATEGORY_HARASSMENT,
    HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
].map((category) => ({ category, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE }));

export const PROXY_FEATURES = [
    'hebrewTutor.analyzeVerse',
    'greekTutor.identifyForms',
    'greekTutor.createTrainingUnit',
    'greekTutor.evaluateResponse',
    'greekTutor.explainMorphology',
    'greekTutor.answerFreeQuestion',
    'greekTutor.analyzeSyntax',
    // Analizador griego (fase 2): rango semántico + sintaxis + traducciones.
    'greekTutor.analyzeVerse',
    'greekTutor.quiz',
    // Tanda 2 — generación y refinamiento del sermón (GeminiAIService).
    'sermon.generateSermon',
    'sermon.generateOutline',
    'sermon.expandSection',
    'sermon.suggestReferences',
    'sermon.refineContent',
    'sermon.titleSuggestions',
    'sermon.validateContext',
    // El refinamiento real del wizard (GeminiSermonGenerator), distinto del
    // validador: es el que reescribe el texto cuando el pastor pide un cambio.
    'sermon.refineContent',
    // Redacción v2 §8.5 — el juez de fidelidad homilética, en SOMBRA. La vara la
    // compone el cliente (los catálogos viven en dominio y `functions` no
    // depende de dominio); acá solo se presta el modelo para adjudicar contra
    // ella. Corte propio en el panel de costos: es caro y muestreado, y hay que
    // poder verlo separado del resto del sermón.
    'sermon.judgeCompliance',
    // Las llamadas GRANDES del wizard: generan documentos completos, así que son
    // las que más pesan por llamada.
    'sermon.generateExegesis',
    'sermon.generateHomiletics',
    'sermon.generateDraft',
    'sermon.regeneratePoint',
    // Traducir una cita de la biblioteca al idioma del pastor, BAJO DEMANDA.
    // Llamada corta y esporádica: se dispara sólo cuando él pulsa "Ver en
    // español" sobre un excerpt en otro idioma, no al generar el borrador.
    // Corte propio en el panel de costos para poder distinguirla de las
    // llamadas grandes del wizard, con las que no tiene nada que ver.
    'sermon.translateCitation',
    // Chat de consulta del Taller (hallazgo 32 del ejercicio de Jonás):
    // preguntas rápidas mientras se arma un punto —pasajes que ilustran,
    // versículos sobre un tema—. Corto y frecuente; no escribe el sermón.
    'sermon.consult',
    // ADR-037 — el acompañante socrático propone ELEMENTOS (ideas decidibles)
    // para una sección, no prosa. Llamada corta y MUY frecuente: se dispara una
    // vez por sección y por "propóneme más", así que su costo escala con las
    // secciones del sermón, no con el sermón. Corte propio para poder medir
    // exactamente eso antes de extender el flujo a las 26 secciones.
    'sermon.proposeElements',
    // ADR-037 — escribe la prosa de UNA sección a partir de lo que el pastor
    // decidió. Corte propio: es la llamada que convierte decisiones en sermón, y
    // su costo escala con las secciones escritas, no con el sermón. Separarla de
    // `generateDraft` permite comparar las dos rutas de generación con datos.
    'sermon.writeSection',
    'sermon.homileticsPreview',
    'sermon.developApproach',
    // Tanda 3 (exégesis), parte 1 — compositores de sección y de artefactos
    // ministeriales.
    // Todos corren en `gemini-2.5-pro` por defecto y traen `topP` explícito, así
    // que caen en la rama de config completa.
    'exegesis.composeVerse',
    // «Agregar una idea a esta sección»: una o dos oraciones y dónde van.
    'exegesis.placeIdea',
    // «Revisión antes de entregar»: la prosa de un versículo contra los
    // criterios del curso. Solo avisa (TP #8, 8b, E3).
    'exegesis.reviewProse',
    // Proponer y revisar la tesis del trabajo (fase «Lecciones del TI #2», 3.3).
    'exegesis.proposeThesis',
    'exegesis.reviewThesis',
    'exegesis.proposeHeadings',
    'exegesis.composeIntroduction',
    'exegesis.composeConclusion',
    'exegesis.composeSermon',
    'exegesis.composeDevotional',
    'exegesis.composeStudyGuide',
    // Tanda 3 (exégesis), parte 2 — el paper académico, el análisis canónico y
    // los tres pasos verificadores. Todos traen `responseSchema` inline salvo
    // el compositor y el orquestador.
    'exegesis.composeAcademicPaper',
    'exegesis.analyzeVerse',
    'exegesis.reviewCoherence',
    'exegesis.classifySourceType',
    'exegesis.verifyCitation',
    'exegesis.generateStep',
    // Tanda 3 (exégesis), parte 3 — detección, extractores, planificador,
    // transformador y los seis pases del asistente expositivo.
    'exegesis.detectPericopes',
    'exegesis.extractRubric',
    // La misma lectura, gratis: crear una rúbrica propia desde un texto
    // (`CreateUserRubricFromText`). No cobra, así que no pide reserva.
    'exegesis.createUserRubric',
    'exegesis.extractStyleManifest',
    // Leer la bibliografía de un sílabo o una lista para el estado del arte.
    'exegesis.extractBibliography',
    // Leer la ficha bibliográfica de la página de créditos del propio libro.
    // Llamada corta, una por libro y a pedido: el usuario pulsa «leer del
    // libro» en la ficha. Lo que el modelo devuelve se filtra en el cliente
    // contra el texto que se le dio, así que no puede colar un dato de
    // memoria.
    'exegesis.readBibliography',
    // Preguntas CANDIDATAS para el encuadre de un estudio para predicar
    // (#11 del ejercicio de Jonás). El pastor las marca o descarta, y el
    // cliente descarta las que citan formas que el pasaje no tiene.
    'exegesis.suggestBriefQuestions',
    'exegesis.planStepCorpus',
    'exegesis.paperToSermon',
    'exegesis.expository.panorama',
    'exegesis.expository.superMacro',
    'exegesis.expository.macro',
    'exegesis.expository.micro',
    'exegesis.expository.preachable',
    'exegesis.expository.fidelityReview',
    // Barrido final — generador de planes de serie y repurposer del sermón.
    // Las dos del repurposer se enumeran porque la feature se arma con el
    // `kind`, y la allowlist no admite texto libre.
    'series.generateObjective',
    'series.generateStructure',
    'sermon.repurpose.devotional',
    'sermon.repurpose.study-guide',
] as const;

/**
 * Consumo total a devolver al llamador.
 *
 * `totalTokenCount` es lo que informa el modelo, pero no siempre viene. El
 * orquestador de exégesis ya traía esta defensa escrita a mano — sumar entrada
 * y salida cuando falta el total — y se sube acá para que la hereden los 18
 * adapters en vez de repetirla en cada uno.
 */
function finishReasonOf(response: { candidates?: ReadonlyArray<{ finishReason?: string }> }): string | null {
    return response.candidates?.[0]?.finishReason ?? null;
}

function totalTokensOf(meta?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number }): number | null {
    if (typeof meta?.totalTokenCount === 'number') return meta.totalTokenCount;
    const summed = (meta?.promptTokenCount ?? 0) + (meta?.candidatesTokenCount ?? 0);
    return summed > 0 ? summed : null;
}

/**
 * Tope del adjunto en base64 (~7,5 MB de bytes reales). El transporte de
 * callables admite hasta 10 MB de petición; se corta antes para que un adjunto
 * grande dé un error claro acá y no un 400 opaco del transporte.
 */
const MAX_INLINE_IMAGE_B64_CHARS = 10_000_000;

const MAX_PROMPT_CHARS = 200_000;
const MAX_SYSTEM_CHARS = 40_000;
// 65.536 es el techo real de salida de gemini-2.5-flash y lo usa el compositor
// académico para papers completos. Un cap menor le habría recortado el
// documento a la mitad sin error visible.
const MAX_OUTPUT_TOKENS_CAP = 65_536;
const DEFAULT_MAX_CALLS_PER_HOUR = 120;
const WINDOW_MS = 3_600_000;

/**
 * La configuración de generación que el llamador puede pedir, en la forma del
 * SDK nuevo, donde `systemInstruction`, seguridad y herramientas viajan juntas.
 * Cada rama elige qué parte le aplica; ninguna la arma a mano.
 */
function configDeGeneracion(
    data: Record<string, unknown>,
    system: string | undefined,
    opciones: { json: boolean; topPYEsquema: boolean; seguridad: boolean },
): GenerateContentConfig {
    return {
        ...(system ? { systemInstruction: system } : {}),
        ...(opciones.seguridad ? { safetySettings: STANDARD_SAFETY } : {}),
        ...(typeof data.temperature === 'number' ? { temperature: data.temperature } : {}),
        ...(opciones.topPYEsquema && typeof data.topP === 'number' ? { topP: data.topP } : {}),
        ...(typeof data.maxOutputTokens === 'number'
            ? { maxOutputTokens: Math.min(data.maxOutputTokens, MAX_OUTPUT_TOKENS_CAP) }
            : {}),
        ...(opciones.json && data.responseMimeType === 'application/json'
            ? { responseMimeType: 'application/json' }
            : {}),
        ...(opciones.topPYEsquema && data.responseSchema ? { responseSchema: data.responseSchema as object } : {}),
    };
}

export const runLlmPrompt = onCall(
    // 120 s alcanzaban mientras el proxy servía respuestas cortas. El compositor
    // académico pide 65.536 tokens de salida en `gemini-2.5-pro`: un paper
    // completo tarda varios minutos y el tope viejo lo habría cortado a la
    // mitad. Es un techo, no una espera: las llamadas cortas siguen volviendo
    // igual de rápido.
    { ...appCheckCallableOptions(), secrets: ['GEMINI_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY'], timeoutSeconds: 540 },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError('unauthenticated', 'User must be authenticated');
        }
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            throw new HttpsError('failed-precondition', 'GEMINI_API_KEY secret not configured');
        }

        const uid = request.auth.uid;
        const data = (request.data ?? {}) as Record<string, unknown>;
        const feature = String(data.feature ?? '');
        if (!(PROXY_FEATURES as readonly string[]).includes(feature)) {
            throw new HttpsError('invalid-argument', `Feature no autorizada: ${feature}`);
        }

        const prompt = String(data.prompt ?? '');
        if (!prompt.trim()) throw new HttpsError('invalid-argument', 'prompt is required');
        if (prompt.length > MAX_PROMPT_CHARS) {
            throw new HttpsError('invalid-argument', `prompt excede ${MAX_PROMPT_CHARS} caracteres`);
        }
        const system = data.system ? String(data.system).slice(0, MAX_SYSTEM_CHARS) : undefined;

        // Solo modelos con precio conocido: si no sabemos cuánto cuesta, no lo
        // corremos. Evita que un cliente pida un modelo caro fuera de la tabla.
        // El modelo lo pedía el navegador. Si la función tiene una ruta asignada
        // en `config/llmRouting`, manda la ruta (ver `ruteoDeModelos`).
        let model = String(data.model ?? MODEL_FAST);
        if (!(model in LLM_PRICING)) {
            throw new HttpsError('invalid-argument', `Modelo no autorizado: ${model}`);
        }

        // Acceso esencial (fase 2): el trabajo nuevo con el asistente se pausa y
        // la lectura reserva una de las consultas del mes. Va antes del cobro y
        // del límite por hora: una llamada pausada no gasta nada.
        await revisarPausaDelEsencial(uid, feature);

        const cfg = await readBudgetConfig();
        const maxPerHour = Number.isFinite(cfg.proxyMaxCallsPerHourPerUser)
            ? cfg.proxyMaxCallsPerHourPerUser
            : DEFAULT_MAX_CALLS_PER_HOUR;
        const allowed = await consumeRateLimitToken(admin.firestore(), {
            bucket: 'llm_proxy',
            key: uid,
            windowMs: WINDOW_MS,
            max: maxPerHour,
        });
        if (!allowed) {
            throw new HttpsError(
                'resource-exhausted',
                'Demasiadas consultas seguidas. Espera unos minutos antes de continuar.',
            );
        }

        // La imagen se valida ANTES del cobro: una inválida no puede dejar
        // una reserva usada sin que el modelo se haya llamado.
        const imagenPedida = data.inlineImage as { mimeType?: unknown; base64?: unknown } | undefined;
        if (imagenPedida) {
            if (!String(imagenPedida.mimeType ?? '').startsWith('image/')) {
                throw new HttpsError('invalid-argument', `inlineImage.mimeType no soportado: ${String(imagenPedida.mimeType ?? '')}`);
            }
            const b64 = String(imagenPedida.base64 ?? '');
            if (!b64 || b64.length > MAX_INLINE_IMAGE_B64_CHARS) {
                throw new HttpsError('invalid-argument', 'inlineImage.base64 vacío o demasiado grande');
            }
        }

        // El cobro de exégesis (2026-10-17): una etiqueta que cobra toma una
        // reserva ANTES de llamar al modelo, y el servidor marca que el modelo
        // se contactó. En sombra sólo se mide; en obligatorio, sin reserva no
        // hay llamada.
        const reservaId = await cobrarLlamadaDeExegesis(uid, feature, cfg.cobroExegesis);

        // Camino con TOOLS (fileSearch del tutor de griego): el port es
        // texto→texto y no las cubre, así que acá se usa el SDK directo y se
        // llama al medidor A MANO. El port es una comodidad, no un requisito: lo
        // que no es negociable es que la llamada salga del servidor y quede medida.
        const ruta = await rutaPara(feature);
        if (ruta) {
            const necesidades = {
                fileSearch: Boolean(data.fileSearchStoreId),
                imagen: Boolean(data.inlineImage),
                esquema: Boolean(data.responseSchema),
            };
            if (!(ruta.model in LLM_PRICING)) {
                console.warn(`[runLlmPrompt] ${feature}: la ruta pide ${ruta.model}, sin precio conocido; se ignora`);
            } else if (!rutaCompatible(ruta, necesidades)) {
                console.warn(
                    `[runLlmPrompt] ${feature}: la ruta ${ruta.provider}/${ruta.model} no cubre ` +
                    `${JSON.stringify(necesidades)}; sigue por Gemini`,
                );
            } else if (ruta.provider === 'gemini') {
                model = ruta.model;
            } else {
                const otro = await conRespaldo(
                    () => porOtroProveedor(ruta.provider as 'openai' | 'anthropic', ruta.model, ruta.reasoning, {
                        feature, uid, system, prompt, data,
                    }),
                    `${feature} (${ruta.provider}/${ruta.model})`,
                );
                if (otro) return otro;
                // Respaldo EN SILENCIO (decisión del fundador, TP #7): el pedido
                // sigue por Gemini con el modelo que pidió el navegador, y el
                // medidor lo registra como cualquier llamada de Gemini.
            }
        }

        const storeId = data.fileSearchStoreId ? String(data.fileSearchStoreId) : '';
        if (storeId) {
            try {
                const ai = new GoogleGenAI({ apiKey });
                // El SDK nuevo tipa `fileSearch`: el `@ts-ignore` y el cast que
                // pedía el viejo desaparecen, y un typo en
                // `fileSearchStoreNames` vuelve a ser un error de compilación.
                // `responseMimeType: application/json` NO es compatible con
                // tools — el llamador limpia el JSON del texto.
                const result = await withGeminiRetry(feature, () => ai.models.generateContent({
                    model,
                    contents: [{ role: 'user', parts: [{ text: prompt }] }],
                    config: {
                        ...configDeGeneracion(data, system, { json: false, topPYEsquema: false, seguridad: false }),
                        tools: [{ fileSearch: { fileSearchStoreNames: [storeId] } }],
                    },
                }));
                const meta = result.usageMetadata;
                void recordLlmUsage({
                    model,
                    feature,
                    userId: uid,
                    inputTokens: meta?.promptTokenCount ?? 0,
                    outputTokens: meta?.candidatesTokenCount ?? 0,
                    thinkingTokens: meta?.thoughtsTokenCount ?? 0,
                });
                return { text: textoDeGemini(result), tokens: totalTokensOf(meta), finishReason: finishReasonOf(result), model };
            } catch (err) {
                throw await fallaDeGemini(feature, 'fileSearch', err, { uid, reservaId });
            }
        }

        // Camino MULTIMODAL (extracción de rúbricas desde imagen): la petición
        // deja de ser un string y pasa a ser `parts`. Se separa de las otras
        // ramas porque lo que cambia es la FORMA del pedido, no su config.
        const inlineImage = data.inlineImage as { mimeType?: unknown; base64?: unknown } | undefined;
        if (inlineImage) {
            const mimeType = String(inlineImage.mimeType ?? '');
            const base64 = String(inlineImage.base64 ?? '');
            if (!mimeType.startsWith('image/')) {
                throw new HttpsError('invalid-argument', `inlineImage.mimeType no soportado: ${mimeType}`);
            }
            if (!base64 || base64.length > MAX_INLINE_IMAGE_B64_CHARS) {
                throw new HttpsError('invalid-argument', 'inlineImage.base64 vacío o demasiado grande');
            }
            try {
                const ai = new GoogleGenAI({ apiKey });
                const config = {
                    ...configDeGeneracion(data, system, { json: true, topPYEsquema: true, seguridad: data.safety === 'standard' }),
                    ...configDeRazonamiento(data.thinking, model),
                };
                const result = await conRespaldoSinRazonamiento(config, c => ai.models.generateContent({
                    model,
                    contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType, data: base64 } }] }],
                    config: c,
                }), `${feature} (inlineImage)`);
                const meta = result.usageMetadata;
                void recordLlmUsage({
                    model,
                    feature,
                    userId: uid,
                    inputTokens: meta?.promptTokenCount ?? 0,
                    outputTokens: meta?.candidatesTokenCount ?? 0,
                    thinkingTokens: meta?.thoughtsTokenCount ?? 0,
                });
                return { text: textoDeGemini(result), tokens: totalTokensOf(meta), finishReason: finishReasonOf(result), model };
            } catch (err) {
                throw await fallaDeGemini(feature, 'inlineImage', err, { uid, reservaId });
            }
        }

        // Camino con CONFIG COMPLETA: `topP` y sobre todo `responseSchema`
        // (salida estructurada) no están en el port. Perderlos no da error —
        // da respuestas peor formadas, que es mucho peor de detectar.
        if (data.topP !== undefined || data.responseSchema) {
            try {
                const ai = new GoogleGenAI({ apiKey });
                // `safety` es un MODIFICADOR, no una rama propia: esta rama se
                // evalúa antes que la de safety, así que sin esto un llamador que
                // pida umbrales explícitos JUNTO con `topP` o `responseSchema` los
                // perdería en silencio.
                const config = {
                    ...configDeGeneracion(data, system, { json: true, topPYEsquema: true, seguridad: data.safety === 'standard' }),
                    ...configDeRazonamiento(data.thinking, model),
                };
                const result = await conRespaldoSinRazonamiento(config, c => withGeminiRetry(feature, () => ai.models.generateContent({
                    model,
                    contents: prompt,
                    config: c,
                })), `${feature} (config)`);
                const meta = result.usageMetadata;
                void recordLlmUsage({
                    model,
                    feature,
                    userId: uid,
                    inputTokens: meta?.promptTokenCount ?? 0,
                    outputTokens: meta?.candidatesTokenCount ?? 0,
                    thinkingTokens: meta?.thoughtsTokenCount ?? 0,
                });
                return { text: textoDeGemini(result), tokens: totalTokensOf(meta), finishReason: finishReasonOf(result), model };
            } catch (err) {
                throw await fallaDeGemini(feature, 'config', err, { uid, reservaId });
            }
        }

        // Camino normal, vía el port: el adapter mide tokens → USD y los atribuye
        // a esta feature y a este usuario.
        // Camino con SAFETY explícito: el port no expone safetySettings, así que
        // acá se usa el SDK y se mide a mano (mismo trato que fileSearch).
        if (data.safety === 'standard') {
            try {
                const ai = new GoogleGenAI({ apiKey });
                // La configuración de generación DEBE viajar acá también. La
                // primera versión de esta rama sólo pasaba `safetySettings`, así
                // que el borrador del sermón perdía su `maxOutputTokens: 24576`
                // y el modo JSON — y fallaba justo en el reintento, que es el
                // camino que cae en esta rama. Y el `system`: esta rama era la
                // única que lo descartaba, así que el reintento del borrador
                // corría sin sus instrucciones. Corregido en la migración.
                const result = await withGeminiRetry(feature, () => ai.models.generateContent({
                    model,
                    contents: prompt,
                    config: configDeGeneracion(data, system, { json: true, topPYEsquema: false, seguridad: true }),
                }));
                const meta = result.usageMetadata;
                void recordLlmUsage({
                    model,
                    feature,
                    userId: uid,
                    inputTokens: meta?.promptTokenCount ?? 0,
                    outputTokens: meta?.candidatesTokenCount ?? 0,
                    thinkingTokens: meta?.thoughtsTokenCount ?? 0,
                });
                return { text: textoDeGemini(result), tokens: totalTokensOf(meta), finishReason: finishReasonOf(result), model };
            } catch (err) {
                throw await fallaDeGemini(feature, 'safety', err, { uid, reservaId });
            }
        }

        const llm = new GeminiLlmClient(apiKey, model, { feature, userId: uid });
        try {
            const text = await llm.generate({
                ...(system ? { system } : {}),
                prompt,
                responseMimeType: data.responseMimeType === 'application/json' ? 'application/json' : 'text/plain',
                ...(typeof data.temperature === 'number' ? { temperature: data.temperature } : {}),
                ...(typeof data.maxOutputTokens === 'number'
                    ? { maxOutputTokens: Math.min(data.maxOutputTokens, MAX_OUTPUT_TOKENS_CAP) }
                    : {}),
            });
            return { text, tokens: llm.lastTotalTokens, finishReason: null, model };
        } catch (err) {
            throw await fallaDeGemini(feature, 'port', err, { uid, reservaId });
        }
    },
);

/**
 * Un pedido de texto (o JSON simple) por OpenAI o Anthropic, vía el port.
 *
 * Sólo llega acá lo que `rutaCompatible` dejó pasar: sin búsqueda en archivos,
 * sin imagen, sin esquema. `topP` y `safety` no tienen equivalente directo y se
 * omiten; el resto de la configuración viaja igual que por Gemini.
 */
async function porOtroProveedor(
    proveedor: 'openai' | 'anthropic',
    modelo: string,
    razonamiento: RutaRazonamiento,
    ctx: { feature: string; uid: string; system?: string; prompt: string; data: Record<string, unknown> },
): Promise<{ text: string; tokens: number | null; finishReason: null; model: string }> {
    const { feature, uid, system, prompt, data } = ctx;
    const clave = proveedor === 'openai' ? process.env.OPENAI_API_KEY : process.env.ANTHROPIC_API_KEY;
    if (!clave) {
        throw new HttpsError('failed-precondition', `${proveedor.toUpperCase()}_API_KEY secret not configured`);
    }
    const opciones = {
        ...(system ? { system } : {}),
        prompt,
        responseMimeType: data.responseMimeType === 'application/json' ? 'application/json' as const : 'text/plain' as const,
        ...(typeof data.temperature === 'number' ? { temperature: data.temperature } : {}),
        ...(typeof data.maxOutputTokens === 'number'
            ? { maxOutputTokens: Math.min(data.maxOutputTokens, MAX_OUTPUT_TOKENS_CAP) }
            : {}),
        ...(data.responseSchema ? { responseSchema: data.responseSchema as object } : {}),
    };
    try {
        if (proveedor === 'openai') {
            const llm = new OpenAiLlmClient(clave, modelo, { feature, userId: uid }, razonamiento ?? 'none');
            // Sin `withGeminiRetry`: el adaptador ya reintenta lo transitorio, y
            // distingue la falta de saldo, que no se arregla reintentando.
            const text = await llm.generate(opciones);
            return { text, tokens: llm.lastTotalTokens, finishReason: null, model: modelo };
        }
        const llm = new AnthropicLlmClient(clave, modelo, opciones.maxOutputTokens ?? 8192, { feature, userId: uid });
        return { text: await llm.generate(opciones), tokens: null, finishReason: null, model: modelo };
    } catch (err) {
        console.error(`[runLlmPrompt] ${feature} (${proveedor}/${modelo}) falló`, err);
        throw new HttpsError('internal', err instanceof Error ? err.message : 'runLlmPrompt failed');
    }
}

/**
 * Lo que pide la ruta a otro proveedor, con Gemini de respaldo.
 *
 * En el TP #7 (Santiago 3:13-18) OpenAI tumbó tres veces en un día un paso
 * del trabajo: el planificador entró en bucle hasta `max_output_tokens`, el
 * filtro de uso rechazó un prompt sobre «sabiduría demoníaca» (Stg 3:15) y un
 * corte de red (ECONNRESET) dejó un análisis a medias. Ninguna era culpa del
 * trabajo, y en las tres el estudiante quedó trabado. Cualquier falla del otro
 * proveedor devuelve `null` y el pedido sigue por Gemini; queda registrada en
 * los logs con «cae a Gemini» para poder medir cuántas veces pasa.
 */
export async function conRespaldo<T>(
    intento: () => Promise<T>,
    etiqueta: string,
    reloj: { ahora: () => number } = { ahora: () => Date.now() },
): Promise<T | null> {
    const desde = reloj.ahora();
    try {
        return await intento();
    } catch (err) {
        const motivo = err instanceof Error ? err.message : err;
        // Una falla tardía no cae: Gemini empezaría de cero con menos de cuatro
        // minutos del límite de 540 s, la función moriría a mitad y el
        // navegador reintentaría la cadena entera, cobrando dos veces
        // (revisión adversarial de A).
        if (reloj.ahora() - desde > SIN_RESPALDO_TRAS_MS) {
            console.error(`[runLlmPrompt] ${etiqueta} falló tarde; sin tiempo para Gemini:`, motivo);
            throw err;
        }
        console.warn(`[runLlmPrompt] ${etiqueta} cae a Gemini:`, motivo);
        return null;
    }
}

/** Después de esto ya no queda tiempo para que Gemini termine dentro de los 540 s. */
export const SIN_RESPALDO_TRAS_MS = 310_000;

type RutaRazonamiento = import('./ruteoDeModelos').RutaDeModelo['reasoning'];

/**
 * El error que recibe el navegador cuando falla la llamada a Gemini.
 *
 * Si la cuenta se quedó sin saldo, el usuario no tiene nada que corregir y
 * reintentar no sirve: recibe `unavailable` con un mensaje honesto y un código
 * para distinguirlo, y el operador recibe el aviso. Cualquier otro fallo sigue
 * siendo `internal`, como antes.
 */
async function fallaDeGemini(
    feature: string,
    rama: string,
    err: unknown,
    cobro: { uid: string; reservaId: string | null },
): Promise<HttpsError> {
    console.error(`[runLlmPrompt] ${feature} (${rama}) falló`, err);
    if (esGeminiSinSaldo(err)) {
        await registrarSinSaldo(admin.firestore(), `asistente:${feature}`);
        // La llamada no le dio nada al pastor: la reserva que tomó se deshace
        // (antes quedaba «usada» y el paso se cobraba igual). Si falla, se
        // avisa en el log y el error sigue siendo el de falta de saldo.
        if (cobro.reservaId) {
            try {
                const { devueltoUsd } = await devolverPorServicioSinSaldo(admin.firestore(), cobro.uid, cobro.reservaId);
                if (devueltoUsd > 0) console.log(`[runLlmPrompt] ${feature}: reserva ${cobro.reservaId} devuelta (US$${devueltoUsd}) por falta de saldo del servicio`);
            } catch (e) {
                console.error(`[runLlmPrompt] ${feature}: no se pudo deshacer la reserva ${cobro.reservaId}`, e);
            }
        }
        return new HttpsError('unavailable', MENSAJE_SIN_SALDO_ASISTENTE, { code: CODIGO_SIN_SALDO });
    }
    return new HttpsError('internal', err instanceof Error ? err.message : 'runLlmPrompt failed');
}
