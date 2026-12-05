import {
    collection,
    doc,
    getDoc,
    getDocs,
    setDoc,
    deleteDoc,
    query,
    where,
    limit,
    writeBatch,
    Timestamp,
    VectorValue,
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { fragmentosDeLaPlataforma, fragmentosDeUnLibro, uidDeLaSesion } from './duenioDeFragmentos';
import { DocumentChunkEntity } from '@dosfilos/domain';


/**
 * FirebaseChunkRepository
 * Stores and retrieves document chunks with embeddings from Firestore
 */
export class FirebaseChunkRepository {
    private collectionName = 'document_chunks';

    /**
     * Save a single chunk
     */
    async create(chunk: DocumentChunkEntity): Promise<void> {
        const ref = doc(db, this.collectionName, chunk.id);
        await setDoc(ref, this.chunkToFirestore(chunk));
    }

    /**
     * Save multiple chunks in batch (more efficient)
     */
    async createBatch(chunks: DocumentChunkEntity[]): Promise<void> {
        const batch = writeBatch(db);

        for (const chunk of chunks) {
            const ref = doc(db, this.collectionName, chunk.id);
            batch.set(ref, this.chunkToFirestore(chunk));
        }

        await batch.commit();
    }

    /**
     * Get all chunks for a resource
     */
    async findByResourceId(resourceId: string): Promise<DocumentChunkEntity[]> {
        const q = query(
            collection(db, this.collectionName),
            where('userId', '==', uidDeLaSesion()),
            where('resourceId', '==', resourceId)
        );

        const snapshot = await getDocs(q);
        return snapshot.docs
            .map(doc => this.firestoreToChunk(doc.id, doc.data()))
            .sort((a, b) => a.chunkIndex - b.chunkIndex);
    }

    /**
     * El ARRANQUE del libro: el texto de sus primeros fragmentos, en orden.
     *
     * Para el lector de portadas cuando el recurso no guarda `textContent`
     * (TP #6: Adamson tenía su índice completo y `textContent` vacío, y la
     * app decía «no tiene texto extraído»). Igualdad + `in` sobre campos
     * distintos se resuelven con los índices simples: no pide índice compuesto.
     */
    async firstChunksText(resourceId: string, count = 8): Promise<string> {
        const docs = await fragmentosDeUnLibro((dueno) => query(
            collection(db, this.collectionName),
            where('userId', '==', dueno),
            where('resourceId', '==', resourceId),
            where('chunkIndex', 'in', Array.from({ length: count }, (_, i) => i)),
        ));
        return docs
            .map(d => this.firestoreToChunk(d.id, d.data()))
            .sort((a, b) => a.chunkIndex - b.chunkIndex)
            .map(c => c.text)
            .join('\n\n');
    }

    /**
     * El texto de una SECCIÓN de un libro sin hojas (A8c): JFB guarda cada
     * versículo como sección («JAS 3:17») y todo en la «hoja 1», así que el
     * visor de PDF no tiene qué abrir. Se lee lo propio o lo compartido
     * (`fragmentosDeUnLibro`); igualdades, sin índice compuesto.
     */
    async textoDeLaSeccion(resourceId: string, seccion: string, max = 24): Promise<string> {
        const docs = await fragmentosDeUnLibro((dueno) => query(
            collection(db, this.collectionName),
            where('userId', '==', dueno),
            where('resourceId', '==', resourceId),
            where('metadata.section', '==', seccion),
            limit(max),
        ));
        return docs
            .map(d => this.firestoreToChunk(d.id, d.data()))
            .sort((a, b) => a.chunkIndex - b.chunkIndex)
            .map(c => c.text.trim())
            .filter(Boolean)
            .join('\n\n');
    }

    /**
     * Get all chunks for a user's library
     */
    async findByUserId(_userId: string): Promise<DocumentChunkEntity[]> {
        const q = query(
            collection(db, this.collectionName),
            // Siempre la sesión: las reglas no dejan leer los de otro.
            where('userId', '==', uidDeLaSesion())
        );

        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => this.firestoreToChunk(doc.id, doc.data()));
    }

    /**
     * Get chunks for specific resources (by IDs)
     */
    async findByResourceIds(resourceIds: string[]): Promise<DocumentChunkEntity[]> {
        if (resourceIds.length === 0) return [];

        // Firestore 'in' query limited to 10 items, batch if needed
        const allChunks: DocumentChunkEntity[] = [];
        const batchSize = 10;

        // Lo propio, de a 10 libros por consulta.
        const uid = uidDeLaSesion();
        for (let i = 0; i < resourceIds.length; i += batchSize) {
            const batchIds = resourceIds.slice(i, i + batchSize);
            const snapshot = await getDocs(query(
                collection(db, this.collectionName),
                where('userId', '==', uid),
                where('resourceId', 'in', batchIds),
            ));
            allChunks.push(...snapshot.docs.map(d => this.firestoreToChunk(d.id, d.data())));
        }
        // Los que no son propios pueden ser de la plataforma: uno por uno, porque
        // la regla mira cada libro (solo los citables; los demás dan vacío).
        const propios = new Set(allChunks.map(c => c.resourceId));
        const resto = [...new Set(resourceIds)].filter(id => !propios.has(id));
        const comunes = await Promise.all(resto.map(id => fragmentosDeLaPlataforma((dueno) => query(
            collection(db, this.collectionName),
            where('userId', '==', dueno),
            where('resourceId', '==', id),
        ))));
        for (const docs of comunes) allChunks.push(...docs.map(d => this.firestoreToChunk(d.id, d.data())));

        return allChunks;
    }

    /**
     * Delete all chunks for a resource
     */
    async deleteByResourceId(resourceId: string): Promise<void> {
        const chunks = await this.findByResourceId(resourceId);
        const batch = writeBatch(db);

        for (const chunk of chunks) {
            batch.delete(doc(db, this.collectionName, chunk.id));
        }

        await batch.commit();
    }

    /**
     * Check if a resource has been chunked
     */
    async hasChunks(resourceId: string): Promise<boolean> {
        const chunks = await this.findByResourceId(resourceId);
        return chunks.length > 0;
    }

    /**
     * Convert chunk entity to Firestore format
     */
    private chunkToFirestore(chunk: DocumentChunkEntity): Record<string, unknown> {
        return {
            resourceId: chunk.resourceId,
            resourceTitle: chunk.resourceTitle,
            resourceAuthor: chunk.resourceAuthor,
            userId: chunk.userId,
            chunkIndex: chunk.chunkIndex,
            text: chunk.text,
            // Store embedding as array (Firestore supports arrays up to 1MB)
            embedding: chunk.embedding || null,
            metadata: chunk.metadata,
            createdAt: Timestamp.fromDate(chunk.createdAt)
        };
    }

    /**
     * Convert Firestore data to chunk entity
     */
    private firestoreToChunk(id: string, data: Record<string, unknown>): DocumentChunkEntity {
        return new DocumentChunkEntity(
            id,
            data.resourceId as string,
            data.resourceTitle as string,
            data.resourceAuthor as string,
            data.userId as string,
            data.chunkIndex as number,
            data.text as string,
            extractEmbedding(data.embedding),
            data.metadata as { page?: number; section?: string; startChar?: number; endChar?: number },
            (data.createdAt as Timestamp)?.toDate() || new Date()
        );
    }
}

/**
 * Normalize the `embedding` field across the two write paths that
 * populate `document_chunks`:
 *
 *   1. Cloud Functions (`indexStructuredDocument`) writes
 *      `FieldValue.vector(...)` via the admin SDK. The web SDK reads
 *      that back as a `VectorValue` instance whose values live behind
 *      `.toArray()` — NOT as `length`-bearing plain array. The legacy
 *      cast `data.embedding as number[]` left it unchanged, the
 *      downstream filter `chunk.embedding.length > 0` then dropped
 *      every chunk silently, and RAG search returned zero results
 *      from a perfectly-indexed library (user surfaced this 2026-05-21).
 *
 *   2. Older chunks (pre-vector-type migration) and any future web-SDK
 *      writes via `toFirestore` below land as plain `number[]`. Both
 *      shapes must keep working.
 *
 * Anything else collapses to `undefined` so callers can drop the
 * chunk rather than feeding bad data into cosine similarity.
 */
function extractEmbedding(raw: unknown): number[] | undefined {
    if (!raw) return undefined;
    if (Array.isArray(raw)) return raw as number[];
    if (raw instanceof VectorValue) return raw.toArray();
    return undefined;
}
