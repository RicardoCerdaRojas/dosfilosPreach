import { PreachingLog, SermonEntity } from '../entities/Sermon';
import type { FidelityReport } from '../entities/FidelityReport';
import type { ContraScanReport } from '../entities/ContraScanReport';

export interface ISermonRepository {
    create(sermon: SermonEntity): Promise<SermonEntity>;
    update(sermon: SermonEntity): Promise<SermonEntity>;
    /** Agrega una predicación al historial sin reescribir las demás (arrayUnion). */
    appendPreachingLog(sermonId: string, log: PreachingLog): Promise<void>;
    delete(id: string): Promise<void>;
    findById(id: string): Promise<SermonEntity | null>;
    findByShareToken(token: string): Promise<SermonEntity | null>;
    findByUserId(userId: string, options?: FindOptions): Promise<SermonEntity[]>;
    /**
     * Trimmed list read for the dashboard — same query as `findByUserId` but
     * returns sermons WITHOUT the heavy fields (`content`, the wizard
     * draft/outline, `citationManifest`, `fidelityReport`,
     * `studyDepthSnapshot`). `wizardProgress` is reduced to
     * `{ currentStep, lastSaved }` so the list's wizard-draft check still
     * works. The full sermon loads via `findById` when one is opened.
     */
    findSummariesByUserId(userId: string, options?: FindOptions): Promise<SermonEntity[]>;
    findAll(options?: FindOptions): Promise<SermonEntity[]>;
    findByDraftId(draftId: string, userId: string): Promise<SermonEntity[]>;
    /**
     * Returns all sermons whose `sourcePaperId` points to the given
     * exegetical paper. Powers the per-paper "Artefactos derivados"
     * panel — every sermon spawned from a paper appears here regardless
     * of which surface (paper detail / planner / dashboard) triggered
     * the generation. Ownership filter mirrors the other queries.
     */
    findBySourcePaperId(userId: string, paperId: string): Promise<SermonEntity[]>;
    /**
     * Phase 3 PR 1 (ADR-029) — Focused write for the fidelity pass
     * result. Avoids round-tripping the full sermon doc when the only
     * thing that changed is the embedded `fidelityReport`. Implementations
     * should patch the single field server-side without re-validating
     * the rest of the sermon.
     */
    updateFidelityReport(sermonId: string, report: FidelityReport): Promise<void>;
    /**
     * Phase 4 PR 1 (ADR-033) — Focused write for the contra-scan
     * confrontation result. Mirrors `updateFidelityReport`: patches the
     * single embedded `contraScanReport` field without re-validating the
     * rest of the sermon. The permanent P3 audit trail.
     */
    updateContraScanReport(sermonId: string, report: ContraScanReport): Promise<void>;
    /**
     * Fase 3.1 — pone o quita la fecha de predicación escribiendo SOLO ese
     * campo. No relee ni reescribe el sermón (no pisa lo que otra pestaña
     * guardó en ese instante) y no cambia `updatedAt`: planificar la fecha
     * no es editar el sermón.
     */
    updateScheduledDate(sermonId: string, date: Date | null): Promise<void>;
    /**
     * Fase 4 — pone el pasaje (`bibleReferences`) escribiendo SOLO ese campo
     * (y `updatedAt`: es una edición del sermón). Desde el detalle, sin pasar
     * por el formulario del editor.
     */
    updateBibleReferences(sermonId: string, references: string[]): Promise<void>;
    /**
     * Fase 6 (revisión) — escrituras de UN campo para lo que se hace desde la
     * lista o el detalle (etiqueta en lote, serie, ocasión). No releen ni
     * reescriben el sermón: un registro de predicación que la tablet agregue
     * en ese instante no se pierde.
     */
    addTag(sermonId: string, tag: string): Promise<void>;
    updateSeriesId(sermonId: string, seriesId: string | null): Promise<void>;
    updateVersionLabel(sermonId: string, label: string | null): Promise<void>;
    /**
     * Fase 5.2 — cambia (`next`) o borra (`null`) UN registro del historial de
     * predicación, en una transacción: lee, reemplaza ese registro y escribe.
     * Lo que otro dispositivo agregó entretanto no se pierde. Si el registro
     * ya no está, error.
     */
    replacePreachingLog(sermonId: string, original: PreachingLog, next: PreachingLog | null): Promise<void>;
    /**
     * Fase 4 — las versiones de un sermón (`versionOf == rootId`) del
     * usuario. Lee solo esa familia; antes el detalle leía la lista entera
     * para encontrarlas.
     */
    findVersionsOf(userId: string, rootId: string): Promise<SermonEntity[]>;
}

export interface FindOptions {
    limit?: number;
    offset?: number;
    orderBy?: 'createdAt' | 'updatedAt' | 'title';
    order?: 'asc' | 'desc';
    status?: 'working' | 'draft' | 'published' | 'archived';
    tags?: string[];
    category?: string;
}
