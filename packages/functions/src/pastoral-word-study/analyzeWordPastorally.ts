import { revisarPausaDelEsencial } from '../llm/pausaDelEsencial';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { GeminiLlmClient } from '../llm/GeminiLlmClient';
import { appCheckCallableOptions } from '../config/appCheckOptions';
import {
    CURATED_LEXICON_VERSION,
    lookupCuratedEntry,
} from './curatedLexicon';
import { MODEL_FAST } from '../llm/modelCatalog';
import { leerLexicoDeLaPalabra } from './lexico/leerLexico';
import { armarAnalisis, buildPrompt, idDeCache, SYSTEM_PROMPT, type AnalysisOutput, type CrossRef, type Curado, type Language } from './promptDelAnalisis';

/**
 * Pastoral Fidelity Phase 1.5 — callable that produces a pastoral
 * analysis for one word from the passage.
 *
 * Flow:
 *   1. Lexicon (since 5d): the Abbott-Smith or BDB entry of the word located
 *      in its verse (D17), in parallel with the cross-refs; never blocks.
 *   2. Build deterministic cache key (language, lemma, passageHash, version,
 *      and the lexicon keys found) and read `pastoralWordAnalyses/{id}`.
 *   3. Curated gloss: by the text lemma first, then the assistant's.
 *   4. Run Gemini Flash with the pastoral analysis prompt.
 *   5. Persist (unless the lexicon read failed: a retry may find it) + return.
 *
 * Cache writes use admin Firestore so client rules can stay read-only.
 *
 * Cost: ~1 Flash call per miss; cached repeats are 1 read.
 */

/**
 * La clave de caché lleva la versión del curado y, desde la fase 5d de
 * confesiones (D21), la de los léxicos: un análisis hecho sin léxico no se
 * sirve a quien ahora lo tendría. Los análisis viejos (`…__1.0.0`) siguen
 * legibles por su id desde los estudios que ya los guardaron.
 */
const VERSION_DE_LEXICOS = 'lex1';
const versionDeCache = () => `${CURATED_LEXICON_VERSION}+${VERSION_DE_LEXICOS}`;

async function fetchCrossRefs(book: string, chapter: number, verse: number): Promise<CrossRef[]> {
    try {
        const db = admin.firestore();
        const ref = db.collection('bibleCrossReferences').doc(`${book.toUpperCase()}-${chapter}-${verse}`);
        const snap = await ref.get();
        if (!snap.exists) return [];
        const parallels = (snap.data()?.parallels ?? []) as Array<{
            book: string;
            chapter: number;
            verse: number;
            topic?: string;
            confidence?: number;
        }>;
        return parallels.map((p) => ({
            reference: `${p.book} ${p.chapter}:${p.verse}`,
            topic: p.topic,
            strength: typeof p.confidence === 'number' ? p.confidence : undefined,
        }));
    } catch (err) {
        console.warn('[analyzeWordPastorally] cross-ref lookup failed', err);
        return [];
    }
}

export const analyzeWordPastorally = onCall(
    { ...appCheckCallableOptions(), secrets: ['GEMINI_API_KEY'], timeoutSeconds: 90 },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError('unauthenticated', 'User must be authenticated');
        }
        // Acceso esencial (relanzamiento, fase 2): trabajo nuevo con el asistente, en pausa.
        await revisarPausaDelEsencial(request.auth.uid, 'sermon.wordStudyAnalyze');
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            throw new HttpsError('failed-precondition', 'GEMINI_API_KEY secret not configured');
        }

        const data = request.data ?? {};
        const word = String(data.word ?? '').trim();
        const lemma = String(data.lemma ?? '').trim();
        const verseRef = String(data.verseRef ?? '').trim();
        const passage = String(data.passage ?? '').trim();
        const passageHash = String(data.passageHash ?? '').trim();
        const language = String(data.language ?? '').toLowerCase() as Language;
        const transliteration = String(data.transliteration ?? '').trim();
        const verseBook = String(data.verseBook ?? '').trim();
        const verseChapter = Number(data.verseChapter);
        const verseNumber = Number(data.verseNumber);

        if (!word || !lemma || !verseRef || !passage || !passageHash) {
            throw new HttpsError('invalid-argument', 'word, lemma, verseRef, passage, passageHash are required');
        }
        if (language !== 'greek' && language !== 'hebrew') {
            throw new HttpsError('invalid-argument', 'language must be greek or hebrew');
        }

        const curatedVersion = CURATED_LEXICON_VERSION;
        const cacheVersion = versionDeCache();

        // 1. Léxico (D17) y cross-refs, en paralelo; ninguno bloquea.
        const [{ lectura: lexico, fallo: falloDelLexico }, crossRefs] = await Promise.all([
            leerLexicoDeLaPalabra({ verseRef, word, lemma, language }),
            verseBook && Number.isFinite(verseChapter) && Number.isFinite(verseNumber)
                ? fetchCrossRefs(verseBook, verseChapter, verseNumber)
                : Promise.resolve<CrossRef[]>([]),
        ]);

        // 2. Caché: la clave lleva las claves del léxico ubicado, así un pedido
        // con otro versículo no sirve ni pisa el análisis de otra palabra.
        const cacheId = idDeCache({ language, lemma, passageHash, version: cacheVersion, claves: lexico?.claves });
        const db = admin.firestore();
        const cacheRef = db.collection('pastoralWordAnalyses').doc(cacheId);
        const cached = await cacheRef.get();
        if (cached.exists) {
            const data = cached.data();
            return { analysis: data?.analysis, cacheHit: true, cacheId };
        }

        // El curado, primero por el lema del texto («Κύριος» → κύριος) y, si no, por el del asistente.
        const lemaDelTexto = lexico ? (language === 'greek' ? lexico.claves[0] : lexico.lema) : undefined;
        const curado: Curado | null = (lemaDelTexto ? lookupCuratedEntry(lemaDelTexto, language) : null)
            ?? lookupCuratedEntry(lemma, language);

        // 3. Gemini call
        // Vía el port: el adapter mide el consumo (tokens → USD) que antes se
        // perdía al llamar al SDK directo. Mismo modelo, misma config.
        const llm = new GeminiLlmClient(apiKey, MODEL_FAST, {
            feature: 'analyzeWordPastorally',
            userId: request.auth?.uid,
        });

        let analysis: AnalysisOutput;
        try {
            const raw = await llm.generate({
                system: SYSTEM_PROMPT,
                prompt: buildPrompt({ word, lemma, verseRef, passage, language, curado, lexico, crossRefs }),
                responseMimeType: 'application/json',
                temperature: 0.3,
            });
            analysis = armarAnalisis(raw, { word, lemma, transliteration, language, curado, lexico });
        } catch (err) {
            console.error('[analyzeWordPastorally] gemini failed', err);
            throw new HttpsError('internal', err instanceof Error ? err.message : 'Analyze failed');
        }

        // 4. Persist cache (best-effort). Si el léxico falló (red, plazo), no
        // se guarda: el próximo pedido lo vuelve a intentar.
        if (falloDelLexico) return { analysis, cacheHit: false, cacheId };
        try {
            await cacheRef.set({
                language,
                lemma,
                passageHash,
                curatedVersion,
                cacheVersion,
                verseRef,
                analysis,
                // Telemetría (5d): cómo se ubicó la palabra, o null si quedó sin léxico.
                lexicoUbicadoPor: lexico?.ubicadaPor ?? null,
                createdAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
            });
        } catch (err) {
            console.warn('[analyzeWordPastorally] cache save failed', err);
        }

        return { analysis, cacheHit: false, cacheId };
    },
);
