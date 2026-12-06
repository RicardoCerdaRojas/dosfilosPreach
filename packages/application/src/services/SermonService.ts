import { FirebaseSermonRepository, AnalyticsService } from '@dosfilos/infrastructure';
import {
    SermonEntity,
    FindOptions,
    Sermon,
    evaluatePublishGate,
    FidelityGateError,
    evaluateContraScanGate,
    ContraScanGateError,
    SermonEditConflictError,
    mergeSermonEdit,
    sermonEditableSnapshot,
    SERMON_EDITABLE_FIELDS,
    isDocumentTooLargeError,
    sermonStatusAfter,
    InvalidSermonStatusTransitionError,
    sermonContentFingerprint,
    normalizeSermonHeadings,
    type SermonStatusAction,
    type SermonEditableSnapshot,
    type PreachingLog,
    type GateOverride,
    type PublishOverrideInput,
    type ContraScanReport,
    type PastoralSeed,
} from '@dosfilos/domain';
import { doc, getDoc, getFirestore, setDoc } from 'firebase/firestore';

export class SermonService {
    private sermonRepository: FirebaseSermonRepository;

    constructor() {
        this.sermonRepository = new FirebaseSermonRepository();
    }

    async createSermon(data: {
        userId: string;
        title: string;
        content: string;
        bibleReferences?: string[];
        tags?: string[];
        category?: string;
        status?: 'working' | 'draft' | 'published' | 'archived';
        authorName?: string;
        seriesId?: string;
        scheduledDate?: Date;
        wizardProgress?: Sermon['wizardProgress'];
        sourceFacultySessionId?: string;
        sourcePaperId?: string;
        projectId?: string;
    }): Promise<SermonEntity> {
        try {
            const sermon = SermonEntity.create({
                userId: data.userId,
                title: data.title,
                // Un markdown pegado con `#` queda en el formato de Preach (D2).
                content: normalizeSermonHeadings(data.content),
                bibleReferences: data.bibleReferences || [],
                tags: data.tags || [],
                category: data.category,
                status: data.status || 'draft',
                isShared: false,
                authorName: data.authorName || 'Pastor',
                seriesId: data.seriesId,
                scheduledDate: data.scheduledDate,
                wizardProgress: data.wizardProgress,
                sourceFacultySessionId: data.sourceFacultySessionId,
                sourcePaperId: data.sourcePaperId,
                projectId: data.projectId,
            });
            const createdSermon = await this.sermonRepository.create(sermon);

            // Track sermon creation
            AnalyticsService.trackSermonCreated(
                createdSermon.id,
                data.bibleReferences?.[0] || 'Unknown'
            ).catch(err => console.warn('[SermonService] Failed to track sermon creation:', err));

            return createdSermon;
        } catch (error: any) {
            throw new Error(error.message || 'Error al crear el sermón');
        }
    }

    async updateSermon(
        id: string,
        data: Partial<{
            title: string;
            content: string;
            bibleReferences: string[];
            tags: string[];
            /** `null` vacía (ver `SermonEntity.update`). */
            category: string | null;
            authorName: string | null;
            status: 'working' | 'draft' | 'published' | 'archived';
            seriesId: string | null;
            scheduledDate: Date | null;
            wizardProgress: any;
            preachingHistory: any[];
            /** Editor tutor session opened for follow-up questions (lazy-created). */
            tutorSessionId: string;
            /** Phase 2.5 PR C (ADR-027) — gate snapshot embedded at generation time. */
            studyDepthSnapshot: import('@dosfilos/domain').StudyDepthSnapshot;
        }>,
        opts: {
            /**
             * Lo que el editor tenía al abrir. Con esto se manda solo lo que el
             * pastor cambió, y si el mismo campo cambió también en el servidor
             * no se guarda: `SermonEditConflictError` (fusión a tres vías).
             */
            expected?: SermonEditableSnapshot;
            /** «Guardar lo mío igual»: sin conflicto, pero igual solo lo que el pastor cambió. */
            force?: boolean;
        } = {},
    ): Promise<SermonEntity> {
        try {
            const sermon = await this.sermonRepository.findById(id);
            if (!sermon) {
                throw new Error('Sermón no encontrado');
            }
            // El estado cambia solo con sus acciones (publicar con revisiones,
            // volver a borrador, archivar, desarchivar), nunca al guardar. El
            // editor manda el estado siempre: si es el actual o el que tenía al
            // abrir (lo cambió otro lado, p. ej. el menú), no es un pedido y se
            // descarta; uno distinto de los dos sí es un error.
            if (data.status !== undefined) {
                const pedido = data.status !== sermon.status && data.status !== opts.expected?.status;
                if (pedido) {
                    throw new Error('El estado del sermón se cambia con Publicar, Archivar o Volver a borrador, no al guardar.');
                }
                const { status: _estado, ...resto } = data;
                data = resto;
            }
            let cambios: typeof data = data;
            if (opts.expected) {
                const { changed, conflicts } = mergeSermonEdit(opts.expected, sermonEditableSnapshot(sermon), data as Partial<SermonEditableSnapshot>);
                if (conflicts.length > 0 && !opts.force) throw new SermonEditConflictError(conflicts, sermon);
                const editables = new Set<string>(SERMON_EDITABLE_FIELDS);
                cambios = Object.fromEntries(
                    Object.entries(data).filter(([k]) => !editables.has(k) || (changed as string[]).includes(k)),
                ) as typeof data;
            }
            // Después de la fusión, para no inventar conflictos: lo que se
            // guarda ya va en el formato de Preach (D2).
            if (typeof cambios.content === 'string') cambios = { ...cambios, content: normalizeSermonHeadings(cambios.content) };
            const updatedSermon = sermon.update(cambios);
            return await this.sermonRepository.update(updatedSermon);
        } catch (error: any) {
            if (error instanceof SermonEditConflictError) throw error;
            if (isDocumentTooLargeError(error)) {
                throw new Error('El sermón es demasiado grande para guardarse (más de 1 MB). Acorta el texto o quita material pegado y vuelve a intentarlo.');
            }
            throw new Error(error.message || 'Error al actualizar el sermón');
        }
    }

    /**
     * La fecha de predicación (fase 3.1). Solo ese campo: ver
     * `ISermonRepository.updateScheduledDate`.
     */
    /**
     * El pasaje del sermón desde el detalle (fase 4). Solo ese campo; vacíos
     * y repetidos fuera.
     */
    async setBibleReferences(id: string, references: string[]): Promise<void> {
        const limpias = [...new Set(references.map((r) => r.trim().replace(/\s+/g, ' ')).filter(Boolean))];
        if (limpias.length === 0) throw new Error('El pasaje está vacío');
        try {
            await this.sermonRepository.updateBibleReferences(id, limpias);
        } catch (error: any) {
            throw new Error(error.message || 'Error al guardar el pasaje');
        }
    }

    async setScheduledDate(id: string, date: Date | null): Promise<void> {
        try {
            await this.sermonRepository.updateScheduledDate(id, date);
        } catch (error: any) {
            throw new Error(error.message || 'Error al guardar la fecha de predicación');
        }
    }

    /** Agrega una etiqueta (sin repetir) — en lote desde la lista (fase 6.4). */
    async addTagToSermon(id: string, tag: string): Promise<void> {
        const limpia = tag.trim();
        if (!limpia) return;
        const sermon = await this.sermonRepository.findById(id);
        if (!sermon) throw new Error('Sermón no encontrado');
        if (sermon.tags.includes(limpia)) return;
        // Solo ese campo (arrayUnion): no pisa lo que otro lugar guarde a la vez.
        await this.sermonRepository.addTag(id, limpia);
    }

    /** La serie del sermón, solo ese campo (fase 6). */
    async setSeriesId(id: string, seriesId: string | null): Promise<void> {
        await this.sermonRepository.updateSeriesId(id, seriesId);
    }

    /** La ocasión de una versión, solo ese campo (fase 6.5). Vacía = null. */
    async setVersionLabel(id: string, label: string | null): Promise<void> {
        await this.sermonRepository.updateVersionLabel(id, label?.trim() || null);
    }

    /** Corrige (`next`) o borra (`null`) un registro del historial (fase 5.2). */
    async replacePreachingLog(id: string, original: PreachingLog, next: PreachingLog | null): Promise<void> {
        try {
            await this.sermonRepository.replacePreachingLog(id, original, next);
        } catch (error: any) {
            throw new Error(error.message || 'Error al cambiar el registro de predicación');
        }
    }

    /**
     * Agrega una predicación al historial SIN reescribirlo: el detalle armaba
     * la lista nueva desde lo que tenía en pantalla, y con el sermón abierto en
     * dos lugares el último borraba la entrada del otro (revisión 2026-11-30).
     */
    async logPreaching(id: string, log: PreachingLog): Promise<void> {
        try {
            await this.sermonRepository.appendPreachingLog(id, log);
        } catch (error: any) {
            throw new Error(error.message || 'Error al registrar la predicación');
        }
    }

    /**
     * Creates an editable VERSION of an existing sermon so the pastor can
     * re-preach the same message in a new context with light edits. Copies
     * only the finished sermon (not the wizard exegetical material) into a
     * fresh `'draft'` linked to the original ROOT via `versionOf`. Works
     * whether `sourceId` is the root or an existing version — the entity
     * resolves the root so the whole family stays a flat group.
     * @param label Optional occasion label (e.g. "Retiro jóvenes 2026").
     */
    async createVersion(sourceId: string, label?: string): Promise<SermonEntity> {
        try {
            const source = await this.sermonRepository.findById(sourceId);
            if (!source) {
                throw new Error('Sermón no encontrado');
            }
            const version = source.createVersion(label?.trim() || undefined);
            return await this.sermonRepository.create(version);
        } catch (error: any) {
            throw new Error(error.message || 'Error al crear la versión del sermón');
        }
    }

    /**
     * Guided-sermon handoff: ensures a sermon doc exists with the SAME id the
     * completed `pastoralSeed` already references (`seed.sermonId`), so the
     * wizard's `getBySermonId` reconnects the 8-step study to the sermon. The
     * guided flow mints only the seed (placeholder sermonId, no doc); this
     * materializes the doc when the pastor crosses into the wizard. Idempotent.
     */
    async ensureSermonForCompletedSeed(seed: PastoralSeed): Promise<SermonEntity> {
        const existing = await this.sermonRepository.findById(seed.sermonId);
        if (existing) return existing;
        const rawTitle = seed.insight?.centralIdea?.trim() || `Sermón sobre ${seed.passage}`;
        const sermon = SermonEntity.create({
            id: seed.sermonId,
            userId: seed.userId,
            title: rawTitle.slice(0, 200),
            content: '',
            bibleReferences: seed.passage ? [seed.passage] : [],
            status: 'draft',
            ...(seed.projectId ? { projectId: seed.projectId } : {}),
        });
        return this.sermonRepository.create(sermon);
    }

    async deleteSermon(id: string): Promise<void> {
        try {
            await this.sermonRepository.delete(id);
        } catch (error: any) {
            throw new Error(error.message || 'Error al eliminar el sermón');
        }
    }

    /**
     * Links (or unlinks, when `projectId` is null) a sermon to a faculty project.
     * Encapsulates the persistence so UI components don't import Firestore directly.
     */
    async linkSermonToProject(sermonId: string, projectId: string | null): Promise<SermonEntity> {
        const sermon = await this.sermonRepository.findById(sermonId);
        if (!sermon) {
            throw new Error('Sermón no encontrado');
        }
        // `null` vacía de verdad; antes `undefined` dejaba el vínculo viejo.
        const updated = sermon.update({ projectId });
        return await this.sermonRepository.update(updated);
    }

    /**
     * La familia de un sermón: el original y sus versiones, de la más vieja a
     * la más nueva (fase 4). Vale abriendo el original o una versión. Si el
     * original ya no existe, queda el sermón abierto como raíz.
     */
    async getVersionFamily(sermon: SermonEntity): Promise<{ root: SermonEntity; versions: SermonEntity[] }> {
        const rootId = sermon.versionOf ?? sermon.id;
        const [root, versions] = await Promise.all([
            // Un original borrado da «sin permiso» (la regla lee `resource`, que no
            // existe), no null: se toma como que no está (revisión, fase 4).
            rootId === sermon.id ? Promise.resolve(sermon) : this.sermonRepository.findById(rootId).catch(() => null),
            this.sermonRepository.findVersionsOf(sermon.userId, rootId),
        ]);
        const porCreacion = (a: SermonEntity, b: SermonEntity) => a.createdAt.getTime() - b.createdAt.getTime();
        if (!root) return { root: sermon, versions: versions.filter((v) => v.id !== sermon.id).sort(porCreacion) };
        return { root, versions: versions.sort(porCreacion) };
    }

    async getSermon(id: string): Promise<SermonEntity | null> {
        try {
            return await this.sermonRepository.findById(id);
        } catch (error: any) {
            throw new Error(error.message || 'Error al obtener el sermón');
        }
    }

    async getUserSermons(userId: string, options?: FindOptions): Promise<SermonEntity[]> {
        try {
            return await this.sermonRepository.findByUserId(userId, options);
        } catch (error: any) {
            throw new Error(error.message || 'Error al obtener los sermones');
        }
    }

    /**
     * Trimmed list read for the dashboard — same options as `getUserSermons`
     * but returns sermons without the heavy fields (content, wizard
     * draft/outline, citationManifest, fidelityReport, studyDepthSnapshot).
     * Keeps the list payload small; the full sermon loads via `getSermon`.
     */
    async getUserSermonSummaries(userId: string, options?: FindOptions): Promise<SermonEntity[]> {
        try {
            return await this.sermonRepository.findSummariesByUserId(userId, options);
        } catch (error: any) {
            throw new Error(error.message || 'Error al obtener los sermones');
        }
    }

    async publishSermon(id: string, override?: PublishOverrideInput): Promise<SermonEntity> {
        try {
            const sermon = await this.sermonRepository.findById(id);
            if (!sermon) {
                throw new Error('Sermón no encontrado');
            }
            sermonStatusAfter(sermon, 'publish');
            this.enforceContraScanGate(sermon);
            await this.enforceFidelityGate(sermon, override);
            const publishedSermon = sermon.publish();
            return await this.sermonRepository.update(publishedSermon);
        } catch (error: any) {
            // Preserve the typed gate refusals so the UI can map `reason` to
            // the right confrontation copy (Phase 3 PR 2 ADR-029 / Phase 4 PR 1 ADR-033).
            if (error instanceof FidelityGateError) throw error;
            if (error instanceof ContraScanGateError) throw error;
            if (error instanceof InvalidSermonStatusTransitionError) throw error;
            throw new Error(error.message || 'Error al publicar el sermón');
        }
    }

    /**
     * Phase 4 PR 1 (ADR-033) — Persists the contra-scan confrontation result.
     * The web flow runs the scan, records the pastor's consideration (or
     * override), and calls this before `publishSermon`. The report is the
     * permanent P3 audit trail; `publishSermon` then re-reads it and refuses
     * a still-unresolved soft-block (defense-in-depth, mirrors the fidelity
     * gate). With the `contra_scan` flag off no report is ever written, so
     * publish behaves exactly as before (blast radius 0).
     */
    async recordContraScan(sermonId: string, report: ContraScanReport): Promise<void> {
        try {
            await this.sermonRepository.updateContraScanReport(sermonId, report);
        } catch (error: any) {
            throw new Error(error.message || 'Error al registrar la revisión de posiciones contrarias');
        }
    }

    /**
     * Phase 4 PR 1 (ADR-033) — Refuses publish when a contra-scan surfaced
     * dissent the pastor never engaged. Bites only when a `contraScanReport`
     * is present (flag on + scan ran). `no-dissent`/`pass` proceed; an
     * unresolved `soft-block` throws so the UI flow cannot be bypassed.
     */
    private enforceContraScanGate(sermon: SermonEntity): void {
        const report = sermon.contraScanReport;
        if (!report) return;
        const decision = evaluateContraScanGate(report.status);
        if (!decision.allowed) {
            throw new ContraScanGateError(decision.reason);
        }
    }

    /**
     * Pastoral Fidelity — Phase 3 PR 2 (ADR-029 §Q3/Q5). Enforces the
     * claim↔source fidelity gate before a sermon publishes.
     *
     * Defense-in-depth: the editor runs the fidelity pass and confronts the
     * pastor before calling publish, but this service is the choke point that
     * actually refuses a blocked publish so the UI flow cannot be bypassed.
     *
     * The gate only bites when a `fidelityReport` is present on the sermon —
     * with the `fidelity_pass` flag off, no report is ever generated, so
     * publish behaves exactly as before (blast radius 0). When the pastor
     * clears a soft-block, the supplied `GateOverride` is stamped + persisted
     * onto the report as the permanent audit record.
     */
    private async enforceFidelityGate(
        sermon: SermonEntity,
        override?: PublishOverrideInput,
    ): Promise<void> {
        const report = sermon.fidelityReport;
        if (!report) return;

        const decision = evaluatePublishGate(report.gateStatus, override);
        if (!decision.allowed) {
            throw new FidelityGateError(decision.reason);
        }

        if (decision.reason === 'soft-block-overridden' && override) {
            const stamped: GateOverride = {
                reason: override.reason.trim(),
                overriddenBy: override.overriddenBy,
                bypassedKind: override.bypassedKind,
                overriddenAt: new Date(),
            };
            await this.sermonRepository.updateFidelityReport(sermon.id, {
                ...report,
                gateOverride: stamped,
            });
            // Keep the in-memory entity consistent for the subsequent publish.
            sermon.fidelityReport = { ...report, gateOverride: stamped };
        }
    }

    /**
     * El asistente escribe su texto en el sermón (al guardar y salir, y antes
     * de publicar). Deja la huella de lo que escribió para darse cuenta, la
     * próxima vez, si alguien lo corrigió en el editor
     * (`wizardWouldOverwriteEdits`). Con `keepContent` el pastor eligió
     * conservar lo corregido: no se tocan ni el texto ni el título.
     */
    async saveWizardRendering(
        id: string,
        fields: { title: string; content: string; bibleReferences: string[]; tags: string[] },
        opts: { keepContent?: boolean } = {},
    ): Promise<SermonEntity> {
        const sermon = await this.sermonRepository.findById(id);
        if (!sermon) throw new Error('Sermón no encontrado');
        const updated = opts.keepContent
            ? sermon.update({ bibleReferences: fields.bibleReferences, tags: fields.tags })
            : sermon.update({
                ...fields,
                ...(sermon.wizardProgress
                    ? { wizardProgress: { ...sermon.wizardProgress, renderedFingerprint: sermonContentFingerprint(fields.content) } }
                    : {}),
            });
        return await this.sermonRepository.update(updated);
    }

    async archiveSermon(id: string): Promise<SermonEntity> {
        return this.changeSermonStatus(id, 'archive');
    }

    /**
     * Volver a borrador, archivar o desarchivar, según la tabla de
     * transiciones del dominio (`sermonStatusAfter`). Publicar NO pasa por
     * aquí: lleva las revisiones y es `publishSermon`.
     */
    async changeSermonStatus(id: string, action: Exclude<SermonStatusAction, 'publish'>): Promise<SermonEntity> {
        try {
            const sermon = await this.sermonRepository.findById(id);
            if (!sermon) {
                throw new Error('Sermón no encontrado');
            }
            sermonStatusAfter(sermon, action);
            const next = action === 'archive' ? sermon.archive() : action === 'unarchive' ? sermon.unarchive() : sermon.unpublish();
            return await this.sermonRepository.update(next);
        } catch (error: any) {
            if (error instanceof InvalidSermonStatusTransitionError) throw error;
            throw new Error(error.message || 'Error al cambiar el estado del sermón');
        }
    }

    async shareSermon(id: string): Promise<string> {
        try {
            const sermon = await this.sermonRepository.findById(id);
            if (!sermon) {
                throw new Error('Sermón no encontrado');
            }
            const sharedSermon = sermon.enableSharing();
            await this.sermonRepository.update(sharedSermon);
            return sharedSermon.shareToken!;
        } catch (error: any) {
            throw new Error(error.message || 'Error al compartir el sermón');
        }
    }

    async unshareSermon(id: string): Promise<void> {
        try {
            const sermon = await this.sermonRepository.findById(id);
            if (!sermon) {
                throw new Error('Sermón no encontrado');
            }
            const unsharedSermon = sermon.disableSharing();
            await this.sermonRepository.update(unsharedSermon);
        } catch (error: any) {
            throw new Error(error.message || 'Error al dejar de compartir el sermón');
        }
    }

    async getSharedSermon(token: string): Promise<SermonEntity | null> {
        try {
            return await this.sermonRepository.findByShareToken(token);
        } catch (error: any) {
            throw new Error(error.message || 'Error al obtener el sermón compartido');
        }
    }

    // Wizard-specific methods
    async createDraft(data: {
        userId: string;
        passage: string;
        wizardProgress?: Sermon['wizardProgress'];
        /** Optional: link this sermon to a project workspace from creation. */
        projectId?: string;
    }): Promise<string> {
        try {
            const sermon = SermonEntity.create({
                userId: data.userId,
                title: `Sermón sobre ${data.passage}`,
                content: '', // Empty until final draft
                bibleReferences: [data.passage],
                tags: [],
                status: 'draft', // 🎯 Using 'draft' for wizard in-progress sermons
                isShared: false,
                authorName: 'Pastor',
                wizardProgress: data.wizardProgress || {
                    currentStep: 1,
                    passage: data.passage,
                    lastSaved: new Date()
                },
                projectId: data.projectId,
            });
            const created = await this.sermonRepository.create(sermon);
            return created.id;
        } catch (error: any) {
            throw new Error(error.message || 'Error al crear borrador de sermón');
        }
    }

    async getInProgressSermons(userId: string): Promise<SermonEntity[]> {
        try {
            // Get ALL sermons (drafts, published, archived) to include those with wizardProgress
            // This allows users to continue editing published sermons in the wizard
            const sermons = await this.sermonRepository.findByUserId(userId, {
                // Removed status filter to include published sermons with wizardProgress
                limit: 50, // Increased to show more sermons
                orderBy: 'updatedAt',
                order: 'desc'
            });

            // Filter sermons that have wizardProgress (includes drafts and published sermons)
            return sermons.filter(s => s.wizardProgress !== undefined);
        } catch (error: any) {
            throw new Error(error.message || 'Error al obtener sermones en progreso');
        }
    }

    async updateWizardProgress(
        sermonId: string,
        progress: Sermon['wizardProgress']
    ): Promise<void> {
        try {
            const sermon = await this.sermonRepository.findById(sermonId);
            if (!sermon) {
                throw new Error('Sermón no encontrado');
            }

            // 🎯 Clean undefined values from progress (Firestore doesn't accept undefined)
            const cleanedProgress = this.removeUndefinedFields(progress);

            const updated = sermon.update({ wizardProgress: cleanedProgress });
            await this.sermonRepository.update(updated);
        } catch (error: any) {
            throw new Error(error.message || 'Error al actualizar progreso del wizard');
        }
    }

    /**
     * Recursively removes undefined fields from an object and handles Date conversion
     * Firestore doesn't accept undefined values and needs proper Date objects
     */
    private removeUndefinedFields(obj: any): any {
        if (obj === null || obj === undefined) {
            return obj;
        }

        // Handle Date objects - convert to JavaScript Date
        if (obj instanceof Date) {
            return obj;
        }

        // Handle Date-like objects (with seconds/nanoseconds from Firestore)
        if (obj && typeof obj === 'object' && 'seconds' in obj && 'nanoseconds' in obj) {
            return new Date(obj.seconds * 1000);
        }

        // Handle string dates — SOLO ISO 8601 ESTRICTO. La heurística anterior
        // ("parsea como fecha y contiene una T") convertía en fecha CUALQUIER
        // texto con una T que el parser laxo de V8 tragara. Caso real: la cita
        // "…A Literary and Theological Commentary, p. 194" tiene la T de
        // "Theological" y V8 lee ", p. 194" como el año 194 — el TEXTO de la
        // cita del pastor se guardó como timestamp del siglo II y su decisión
        // se perdió. Un dato del usuario jamás se coerciona por adivinanza.
        if (typeof obj === 'string') {
            return ISO_DATE_STRING.test(obj) ? new Date(obj) : obj;
        }

        if (Array.isArray(obj)) {
            return obj.map(item => this.removeUndefinedFields(item));
        }

        if (typeof obj === 'object') {
            const cleaned: any = {};
            for (const key in obj) {
                const value = obj[key];
                if (value !== undefined) {
                    // Special handling for lastSaved field
                    if (key === 'lastSaved' && value) {
                        if (value instanceof Date) {
                            cleaned[key] = value;
                        } else if (typeof value === 'object' && 'seconds' in value) {
                            cleaned[key] = new Date(value.seconds * 1000);
                        } else {
                            cleaned[key] = new Date(value);
                        }
                    } else {
                        cleaned[key] = this.removeUndefinedFields(value);
                    }
                }
            }
            return cleaned;
        }

        return obj;
    }

    async getPublishedVersions(draftId: string, userId: string): Promise<SermonEntity[]> {
        return await this.sermonRepository.findByDraftId(draftId, userId);
    }

    /**
     * Reads the canvas annotation snapshot persisted under
     * `sermons/{id}/annotations/main`. Returns the parsed snapshot
     * object (the engine-specific type lives in the web adapter; the
     * service deals in opaque `unknown` so the domain doesn't depend
     * on the drawing engine). Falls back to the legacy `snapshot`
     * field for pre-JSON migration docs.
     */
    async getAnnotationSnapshot(sermonId: string): Promise<unknown | null> {
        const db = getFirestore();
        const snap = await getDoc(doc(db, 'sermons', sermonId, 'annotations', 'main'));
        if (!snap.exists()) return null;
        const data = snap.data();
        if (data?.snapshotJSON) {
            try {
                return JSON.parse(data.snapshotJSON as string);
            } catch (err) {
                console.error('[SermonService] Failed to parse annotation JSON:', err);
                return null;
            }
        }
        if (data?.snapshot) return data.snapshot;
        return null;
    }

    /**
     * Persists an annotation snapshot. Stored as a JSON string
     * because Firestore rejects nested arrays (which tldraw / canvas
     * snapshots produce). Caller (the React hook) debounces writes —
     * the service is a pure boundary.
     */
    async saveAnnotationSnapshot(sermonId: string, snapshot: unknown): Promise<void> {
        const db = getFirestore();
        await setDoc(doc(db, 'sermons', sermonId, 'annotations', 'main'), {
            snapshotJSON: JSON.stringify(snapshot),
            updatedAt: new Date(),
        });
    }
}

// Singleton instance
export const sermonService = new SermonService();


/**
 * Fecha ISO 8601 completa ("2026-08-26T13:19:34.393Z"), y nada más.
 * Exportada para poder probar el caso que corrompió datos reales.
 */
export const ISO_DATE_STRING = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/;
