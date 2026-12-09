import {
    collection,
    doc,
    getDoc,
    getDocs,
    setDoc,
    updateDoc,
    deleteDoc,
    query,
    where,
    orderBy,
    limit,
    Timestamp,
    onSnapshot,
    documentId
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { LibraryResourceEntity, SYSTEM_SOURCE_OWNER_ID } from '@dosfilos/domain';

export interface ILibraryRepository {
    create(resource: LibraryResourceEntity): Promise<void>;
    findById(id: string): Promise<LibraryResourceEntity | null>;
    findByUserId(userId: string): Promise<LibraryResourceEntity[]>;
    getResourcesByIds(userId: string, ids: readonly string[]): Promise<LibraryResourceEntity[]>;
    subscribeToUserResources(userId: string, callback: (resources: LibraryResourceEntity[]) => void): () => void;
    update(id: string, updates: Partial<LibraryResourceEntity>): Promise<void>;
    delete(id: string): Promise<void>;
    findCoreResources(): Promise<LibraryResourceEntity[]>;
    findSystemResources(): Promise<LibraryResourceEntity[]>;
}

export class FirebaseLibraryRepository implements ILibraryRepository {
    private collectionName = 'library_resources';

    async create(resource: LibraryResourceEntity): Promise<void> {
        const ref = doc(db, this.collectionName, resource.id);
        await setDoc(ref, this.resourceToFirestore(resource));
    }

    async findById(id: string): Promise<LibraryResourceEntity | null> {
        const ref = doc(db, this.collectionName, id);
        const snap = await getDoc(ref);

        if (!snap.exists()) return null;

        return this.firestoreToResource(snap.id, snap.data());
    }

    async findByUserId(userId: string): Promise<LibraryResourceEntity[]> {
        const q = query(
            collection(db, this.collectionName),
            where('userId', '==', userId),
            orderBy('createdAt', 'desc')
        );

        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => this.firestoreToResource(doc.id, doc.data()));
    }

    /**
     * Los recursos del usuario con ESOS ids, sin bajar la biblioteca entera.
     *
     * El panel del proyecto traía todos los `library_resources` del usuario
     * (cada uno pesa hasta 800 KB) para quedarse con las tres o cuatro fuentes
     * del proyecto. Aquí se piden por id, en lotes de 30 (el tope de `in`).
     *
     * El filtro por dueño va siempre: las reglas rechazan ENTERA una consulta
     * que no lo garantice, y con él un id ajeno o de la biblioteca común no
     * entra (igual que antes, cuando se filtraba en el cliente). Los ids
     * repetidos se piden una vez; los que no existen no vuelven. El orden es
     * el de `ids`. Un documento ilegible se salta con un aviso en la consola.
     */
    async getResourcesByIds(userId: string, ids: readonly string[]): Promise<LibraryResourceEntity[]> {
        const unicos = [...new Set(ids.filter(id => typeof id === 'string' && id !== ''))];
        if (!userId || unicos.length === 0) return [];

        const LOTE = 30;
        const lotes: string[][] = [];
        for (let i = 0; i < unicos.length; i += LOTE) lotes.push(unicos.slice(i, i + LOTE));

        const respuestas = await Promise.all(lotes.map(lote => getDocs(query(
            collection(db, this.collectionName),
            where('userId', '==', userId),
            where(documentId(), 'in', lote),
        ))));
        const porId = new Map<string, LibraryResourceEntity>();
        for (const snap of respuestas) {
            for (const d of snap.docs) {
                // Un documento que la entidad rechaza (un título de menos de 3
                // letras, sin archivo ni texto) no tumba las demás fuentes.
                try {
                    porId.set(d.id, this.firestoreToResource(d.id, d.data()));
                } catch (err) {
                    console.warn(`[FirebaseLibraryRepository.getResourcesByIds] recurso ${d.id} ilegible:`, err);
                }
            }
        }
        return unicos.flatMap(id => {
            const recurso = porId.get(id);
            return recurso ? [recurso] : [];
        });
    }

    /**
     * Los recursos del usuario con ESE título exacto. Lo usa el verificador
     * de citas del sermón: la atribución la arma nuestro motor con el título
     * del recurso, así que la igualdad alcanza, y traer sólo ese documento
     * evita bajar la biblioteca entera (cada uno pesa hasta 800 KB).
     */
    async findByUserIdAndTitle(userId: string, title: string): Promise<LibraryResourceEntity[]> {
        const q = query(
            collection(db, this.collectionName),
            where('userId', '==', userId),
            where('title', '==', title),
            limit(3),
        );
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => this.firestoreToResource(doc.id, doc.data()));
    }

    /**
     * System sources are platform-preloaded resources (e.g. SBL GNT)
     * stored under the sentinel `SYSTEM_SOURCE_OWNER_ID`. Every user
     * sees them in their library alongside their own uploads — the
     * library service unions both sets before returning.
     */
    async findSystemResources(): Promise<LibraryResourceEntity[]> {
        // Solo los citables: las reglas no dejan leer los demás (2026-12-04) y
        // rechazarían entera una consulta que no lo fije. Son pocos: se ordenan
        // aquí, sin índice compuesto.
        const q = query(
            collection(db, this.collectionName),
            where('userId', '==', SYSTEM_SOURCE_OWNER_ID),
            where('publiclyCitable', '==', true),
        );
        const snapshot = await getDocs(q);
        return snapshot.docs
            .map(doc => this.firestoreToResource(doc.id, doc.data()))
            .sort((a, b) => (b.createdAt?.getTime?.() ?? 0) - (a.createdAt?.getTime?.() ?? 0));
    }

    /**
     * Los recursos «core» globales (`coreStores` con `'global'`). Devuelve
     * vacío a propósito: nada escribe `'global'` (las claves de los stores
     * son exegesis, homiletics, generic…) y en producción hay 0 (2026-10-16).
     * Además, la consulta no filtraba por dueño, y las reglas de
     * `library_resources` ahora la rechazarían entera: tumbaba el
     * planificador. Los libros core se leen en el servidor (callables).
     */
    async findCoreResources(): Promise<LibraryResourceEntity[]> {
        return [];
    }

    subscribeToUserResources(
        userId: string,
        callback: (resources: LibraryResourceEntity[]) => void,
        onError?: (error: Error) => void
    ): () => void {
        const q = query(
            collection(db, this.collectionName),
            where('userId', '==', userId),
            orderBy('createdAt', 'desc')
        );

        const unsubscribe = onSnapshot(
            q,
            (snapshot) => {
                const resources = snapshot.docs.map(doc =>
                    this.firestoreToResource(doc.id, doc.data())
                );
                callback(resources);
            },
            (error) => {
                console.error("Error in subscribeToUserResources:", error);
                if (onError) onError(error);
            }
        );

        return unsubscribe;
    }

    async delete(id: string): Promise<void> {
        await deleteDoc(doc(db, this.collectionName, id));
    }

    async update(id: string, updates: Partial<LibraryResourceEntity>): Promise<void> {
        const ref = doc(db, this.collectionName, id);
        await updateDoc(ref, this.buildFirestoreUpdates(updates));
    }

    /**
     * Qué campos de una actualización llegan a Firestore.
     *
     * Es una lista blanca, y ésa es la trampa: lo que no está enumerado se
     * descarta SIN AVISAR. La numeración impresa estuvo así — la pantalla de
     * calibración guardaba, la escritura llegaba con `updatedAt` y nada más, y
     * el recurso seguía diciendo `origin: 'detected'`. Desde afuera es
     * indistinguible de un guardado que funcionó.
     *
     * Al agregar un campo persistible a `LibraryResource`, agregarlo TAMBIÉN
     * acá. Está separado del `updateDoc` para poder probarlo sin Firestore
     * vivo, que es la única forma de que un olvido se note antes de producción.
     */
    buildFirestoreUpdates(updates: Partial<LibraryResourceEntity>): Record<string, any> {
        const firestoreUpdates: any = {};

        if (updates.title !== undefined) firestoreUpdates.title = updates.title;
        if (updates.author !== undefined) firestoreUpdates.author = updates.author;
        if (updates.type !== undefined) firestoreUpdates.type = updates.type;
        if (updates.preferredForPhases !== undefined) firestoreUpdates.preferredForPhases = updates.preferredForPhases;
        // v1.5 commit 6: exegetical classification cache. Allow
        // setting (string) and unsetting (null/undefined → null in
        // Firestore so the field is explicitly cleared rather than
        // left stale).
        if (updates.exegeticalType !== undefined) {
            firestoreUpdates.exegeticalType = updates.exegeticalType ?? null;
        }
        // v1.7 smart-match metadata. Both fields are user-editable from
        // the metadata dialog; persist whatever the caller passed.
        if (updates.coversBibleBooks !== undefined) {
            firestoreUpdates.coversBibleBooks = [...updates.coversBibleBooks];
        }
        if (updates.scope !== undefined) {
            firestoreUpdates.scope = updates.scope;
        }
        if (updates.updatedAt !== undefined) firestoreUpdates.updatedAt = Timestamp.fromDate(updates.updatedAt);

        // 🎯 Core Library stores
        if (updates.coreStores !== undefined) firestoreUpdates.coreStores = updates.coreStores;

        // Numeración impresa: es lo que decide si una cita puede decir «p. N»
        // o tiene que decir «hoja N».
        if (updates.pageNumbering !== undefined) {
            firestoreUpdates.pageNumbering = updates.pageNumbering ?? null;
        }

        // Datos de la portada: es lo que separa una bibliografía copiada del
        // libro de una inventada por el modelo.
        if (updates.bibliography !== undefined) {
            firestoreUpdates.bibliography = updates.bibliography ?? null;
        }

        // Quién escribió el texto. Decide si puede enseñar el registro del
        // autor, así que un olvido acá haría que la marca se guarde «bien»
        // y el perfil de voz no lo encuentre nunca.
        if (updates.authoredByUser !== undefined) {
            firestoreUpdates.authoredByUser = !!updates.authoredByUser;
        }

        return firestoreUpdates;
    }

    private resourceToFirestore(resource: LibraryResourceEntity): any {
        const doc: any = {
            userId: resource.userId,
            title: resource.title,
            author: resource.author,
            type: resource.type,
            storageUrl: resource.storageUrl,
            mimeType: resource.mimeType,
            sizeBytes: resource.sizeBytes,
            textExtractionStatus: resource.textExtractionStatus || 'pending',
            textContent: resource.textContent || null,
            textContentUrl: (resource as any).textContentUrl || null,
            characterCount: (resource as any).characterCount || null,
            pageCount: resource.pageCount || null,
            preferredForPhases: resource.preferredForPhases || [],
            metadata: resource.metadata || {},
            // 🎯 Core Library stores
            coreStores: resource.coreStores || [],
            createdAt: Timestamp.fromDate(resource.createdAt),
            updatedAt: Timestamp.fromDate(resource.updatedAt)
        };
        // User-chosen tier — only persist when explicitly set so the
        // cloud function's "field absent → default cascade" branch
        // still works for resources uploaded before this field existed.
        if (resource.requestedExtractionMode) {
            doc.requestedExtractionMode = resource.requestedExtractionMode;
        }
        // El informe previo al subir: lo lee la ficha de extracción para
        // cruzarlo con el resultado. Sólo existe en subidas nuevas.
        if (resource.preflight) {
            doc.preflight = { ...resource.preflight };
        }
        // v1.7 smart-match metadata. Persist when set so the upload
        // form's autocompleted suggestion travels to Firestore; legacy
        // resources (where neither was set) read back as `[]` + 'book'
        // via the deserializer defaults.
        if (resource.coversBibleBooks !== undefined) {
            doc.coversBibleBooks = [...resource.coversBibleBooks];
        }
        if (resource.scope !== undefined) {
            doc.scope = resource.scope;
        }
        if (resource.isSystemSource !== undefined) {
            doc.isSystemSource = resource.isSystemSource;
        }
        // Quién escribió el texto. Se persiste sólo cuando se declaró: la
        // ausencia significa «no se sabe», que es distinto de «no es suyo».
        if (resource.authoredByUser !== undefined) {
            doc.authoredByUser = resource.authoredByUser;
        }
        // ADR-006 / PR 0.3 — rights-aware citation metadata. Persist
        // only when explicitly set so the conservative defaults in
        // `firestoreToResource` continue to govern legacy docs.
        if (resource.license !== undefined) doc.license = resource.license;
        if (resource.licenseUrl !== undefined) doc.licenseUrl = resource.licenseUrl;
        if (resource.copyrightNotice !== undefined) doc.copyrightNotice = resource.copyrightNotice;
        if (resource.ingestionStatus !== undefined) doc.ingestionStatus = resource.ingestionStatus;
        if (resource.riskLevel !== undefined) doc.riskLevel = resource.riskLevel;
        if (resource.requiredAttribution !== undefined) doc.requiredAttribution = resource.requiredAttribution;
        if (resource.specialHandling !== undefined) doc.specialHandling = resource.specialHandling;
        if (resource.citation !== undefined) doc.citation = resource.citation;
        return doc;
    }

    /**
     * Pública para poder probarla sin Firestore vivo, igual que
     * `buildFirestoreUpdates`: los dos son listas blancas, y lo que no está
     * enumerado desaparece sin avisar.
     */
    firestoreToResource(id: string, data: any): LibraryResourceEntity {
        const resource = new LibraryResourceEntity(
            id,
            data.userId,
            // El tipo declara `title` y `author` como string no nulable, pero
            // hay recursos en producción con `author: null` — subidos antes de
            // que el formulario lo exigiera. Sin esta coerción el null viaja
            // hasta cualquier consumidor que confíe en el tipo, y el primero
            // que le haga `.toLowerCase()` revienta.
            data.title ?? '',
            data.author ?? '',
            data.type,
            data.storageUrl,
            data.mimeType,
            data.sizeBytes,
            data.textExtractionStatus || 'pending',
            data.textContent || undefined,
            data.createdAt?.toDate() || new Date(),
            data.updatedAt?.toDate() || new Date(),
            data.preferredForPhases || undefined,
            data.metadata || undefined,
            data.pageCount || undefined,
            data.coreStores || undefined,
            data.isSystemSource === true,
        );
        // Add new fields directly
        (resource as any).textContentUrl = data.textContentUrl || undefined;
        (resource as any).characterCount = data.characterCount || undefined;
        // 🎯 Core Library stores
        (resource as any).coreStores = data.coreStores || [];
        // v1.5 exegesis readiness probe — extraction + indexing metadata
        // written by the cloud functions (extraction pipeline + auto-index
        // trigger). The web client reads these to decide whether a resource
        // can serve as a source of curated excerpts.
        (resource as any).extractionVersion = data.extractionVersion || undefined;
        (resource as any).structuredContentUrl = data.structuredContentUrl || undefined;
        (resource as any).extractedWithLlamaParse = data.extractedWithLlamaParse ?? undefined;
        (resource as any).indexingStatus = data.indexingStatus || undefined;
        (resource as any).indexerVersion = data.indexerVersion || undefined;
        (resource as any).exegeticalType = data.exegeticalType || undefined;
        (resource as any).requestedExtractionMode = data.requestedExtractionMode || undefined;
        (resource as any).extractionWarning = data.extractionWarning ?? undefined;
        (resource as any).extractionError = data.extractionError || undefined;
        (resource as any).extractionFailureReason = data.extractionFailureReason || undefined;
        (resource as any).indexingError = data.indexingError ?? undefined;
        (resource as any).processingStartedAt = data.processingStartedAt?.toDate?.() ?? undefined;
        // Tres campos que las funciones escriben y la tarjeta sabe mostrar, y
        // que durante meses no se copiaban acá. Sin ellos la interfaz tenía el
        // código listo y nunca lo ejecutaba: la píldora decía «Procesando…» a
        // secas en una cadena de dos horas con su avance escrito en Firestore
        // (#598), un índice que llegó a la página 433 de 711 se mostraba «Listo»
        // en verde (#540), y las páginas que la extracción no pudo leer no se
        // avisaban. Este mapper es una LISTA BLANCA: todo campo nuevo del
        // dominio que la web consuma tiene que pasar por aquí, o no existe.
        (resource as any).extractionProgress = data.extractionProgress ?? undefined;
        (resource as any).indexingWarning = data.indexingWarning ?? undefined;
        (resource as any).paginasFaltantes = data.paginasFaltantes ?? undefined;
        resource.pdfPageCount = typeof data.pdfPageCount === 'number' ? data.pdfPageCount : undefined;
        resource.textoEstructuradoVacio = data.textoEstructuradoVacio === true ? true : undefined;
        // Numeración impresa por tramos. Ausente en todo recurso subido antes
        // de la calibración: `undefined` significa «no se sabe», y quien cite
        // debe rotular el número como hoja en vez de fingir una página.
        (resource as any).pageNumbering = data.pageNumbering ?? undefined;
        (resource as any).scriptCensus = data.scriptCensus ?? undefined;
        // Ausente en todo recurso subido antes de pedir la portada:
        // `undefined` significa «no se ha escrito», y la bibliografía lo
        // muestra como hueco en vez de rellenarlo.
        (resource as any).bibliography = data.bibliography ?? undefined;
        (resource as any).authoredByUser = data.authoredByUser === true;
        // v1.7 smart-match metadata. Legacy docs (uploaded before v1.7)
        // have neither field set in Firestore — default coversBibleBooks
        // to [] and scope to 'book' so the smart-match dialog treats
        // them as "unclassified, please nudge user to fill in".
        (resource as any).coversBibleBooks = Array.isArray(data.coversBibleBooks)
            ? [...data.coversBibleBooks]
            : [];
        (resource as any).scope = data.scope ?? 'book';
        (resource as any).isSystemSource = data.isSystemSource === true ? true : undefined;
        // ADR-006 / PR 0.3 — rights-aware citation metadata.
        // Legacy docs lack these fields entirely; default to conservative
        // values (`unknown` license + `requires_manual_review`) so the
        // citation engine treats unclassified user uploads as restricted
        // until the admin tags them via CoreLibraryAdmin.
        (resource as any).license = data.license ?? 'unknown';
        (resource as any).licenseUrl = data.licenseUrl ?? undefined;
        (resource as any).copyrightNotice = data.copyrightNotice ?? undefined;
        (resource as any).ingestionStatus = data.ingestionStatus ?? 'requires_manual_review';
        (resource as any).riskLevel = data.riskLevel ?? undefined;
        (resource as any).requiredAttribution = Array.isArray(data.requiredAttribution)
            ? data.requiredAttribution
            : undefined;
        (resource as any).specialHandling = Array.isArray(data.specialHandling)
            ? data.specialHandling
            : undefined;
        (resource as any).citation = data.citation ?? undefined;
        return resource;
    }
}
