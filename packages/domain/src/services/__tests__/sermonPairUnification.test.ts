import { describe, it, expect } from 'vitest';
import { planSermonPairUnification, type PairSermonDoc } from '../sermonPairUnification';

const now = new Date('2026-11-30T15:00:00Z');
const opts = { now, newId: () => 'nuevo-1' };
const d = (y: number, m: number) => new Date(Date.UTC(y, m - 1, 1));

const borrador = (data: Record<string, unknown> = {}, annotations = 0): PairSermonDoc => ({
    id: 'B',
    annotations,
    data: {
        userId: 'u1', title: 'Jonás 1:1-3', content: 'Texto del estudio.', status: 'draft', bibleReferences: ['Jonás 1:1-3'], tags: [],
        authorName: 'Pastor', updatedAt: d(2026, 10), preachingHistory: [],
        wizardProgress: { currentStep: 3, publishedCopyId: 'C2', lastPublishedAt: d(2026, 9), draft: { title: 'x' } },
        ...data,
    },
});
const copia = (id: string, createdAt: Date, data: Record<string, unknown> = {}, annotations = 0): PairSermonDoc => ({
    id,
    annotations,
    data: {
        userId: 'u1', title: 'La huida', content: 'Texto del estudio.', status: 'published', bibleReferences: ['Jonás 1:1-3'], tags: ['huida'],
        authorName: 'Ricardo', createdAt, publishedAt: createdAt, sourceSermonId: 'B', preachingHistory: [],
        ...data,
    },
});

describe('planSermonPairUnification (fase 2.2, «unificar sin perder»)', () => {
    it('queda el borrador con lo de la ÚLTIMA copia; la última se absorbe y las viejas se archivan', () => {
        const p = planSermonPairUnification(borrador(), [copia('C1', d(2026, 8)), copia('C2', d(2026, 9), { content: 'Corregido en el púlpito.' })], opts);
        expect(p.blockers).toEqual([]);
        expect(p.draftId).toBe('B');
        expect(p.deleteCopyId).toBe('C2');
        expect(p.survivorSet).toMatchObject({ title: 'La huida', content: 'Corregido en el púlpito.', status: 'published', publishedAt: d(2026, 9), authorName: 'Ricardo', tags: ['huida'] });
        expect(p.survivorDelete).toContain('wizardProgress.publishedCopyId');
        expect(p.archivedCopies).toEqual([
            { id: 'C1', set: expect.objectContaining({ status: 'archived', versionOf: 'B', versionLabel: 'Publicación anterior (2026-08-01)' }), delete: ['sourceSermonId'] },
        ]);
    });

    it('REGRESIÓN: el texto propio del borrador (distinto) no se pierde: versión archivada con sus anotaciones', () => {
        const p = planSermonPairUnification(borrador({ content: 'Seguí trabajando en el estudio.' }, 1), [copia('C2', d(2026, 9), {}, 0)], opts);
        expect(p.preservedDraft).toMatchObject({
            id: 'nuevo-1',
            takesDraftAnnotations: true,
            data: { content: 'Seguí trabajando en el estudio.', status: 'archived', versionOf: 'B', userId: 'u1', isShared: false },
        });
        expect(p.annotationsFromCopy).toBeNull();
    });

    it('mismo texto: no crea versión; las anotaciones de la copia se mudan', () => {
        const p = planSermonPairUnification(borrador(), [copia('C2', d(2026, 9), {}, 1)], opts);
        expect(p.preservedDraft).toBeNull();
        expect(p.annotationsFromCopy).toBe('C2');
    });

    it('un título distinto con el mismo texto no crea versión (el título del borrador suele ser el pasaje)', () => {
        const p = planSermonPairUnification(borrador({ title: 'Otro título del estudio' }), [copia('C2', d(2026, 9))], opts);
        expect(p.preservedDraft).toBeNull();
        expect(p.survivorSet.title).toBe('La huida');
    });

    it('con texto distinto, la versión guarda el título del borrador', () => {
        const p = planSermonPairUnification(borrador({ title: 'Otro título del estudio', content: 'Otro.' }), [copia('C2', d(2026, 9))], opts);
        expect(p.preservedDraft?.data.title).toBe('Otro título del estudio');
    });

    it('borrador vacío: no hay texto propio que guardar', () => {
        expect(planSermonPairUnification(borrador({ content: '' }), [copia('C2', d(2026, 9))], opts).preservedDraft).toBeNull();
    });

    it('historial sumado, enlace compartido y fecha de la copia', () => {
        const h1 = { date: d(2026, 9), location: 'Iglesia' };
        const p = planSermonPairUnification(
            borrador({ preachingHistory: [{ date: d(2026, 1) }] }),
            [copia('C2', d(2026, 9), { preachingHistory: [h1], isShared: true, shareToken: 'tok', scheduledDate: d(2026, 12) })],
            opts,
        );
        expect(p.survivorSet.preachingHistory).toHaveLength(2);
        expect(p.survivorSet).toMatchObject({ isShared: true, shareToken: 'tok', scheduledDate: d(2026, 12) });
    });

    it('copia archivada: el sermón queda archivado', () => {
        expect(planSermonPairUnification(borrador(), [copia('C2', d(2026, 9), { status: 'archived' })], opts).survivorSet.status).toBe('archived');
    });

    it('un borrador que es versión de otro: las versiones apuntan a la raíz', () => {
        const p = planSermonPairUnification(borrador({ versionOf: 'R', content: 'Distinto.' }), [copia('C1', d(2026, 8)), copia('C2', d(2026, 9))], opts);
        expect(p.preservedDraft?.data.versionOf).toBe('R');
        expect(p.archivedCopies[0]!.set.versionOf).toBe('R');
    });

    it('lo que no se puede unificar sin perder algo queda bloqueado', () => {
        expect(planSermonPairUnification(borrador({}, 1), [copia('C2', d(2026, 9), {}, 1)], opts).blockers).toEqual([
            'el borrador y la copia tienen anotaciones sobre el mismo texto',
        ]);
        expect(planSermonPairUnification(borrador(), [copia('C2', d(2026, 9), { content: ' ' })], opts).blockers).toContain('la última copia no tiene texto');
        expect(planSermonPairUnification(borrador(), [copia('C2', d(2026, 9), { userId: 'otro' })], opts).blockers).toContain('la copia es de otro usuario');
        expect(
            planSermonPairUnification(borrador({ isShared: true, shareToken: 'a' }), [copia('C2', d(2026, 9), { isShared: true, shareToken: 'b' })], opts).blockers,
        ).toHaveLength(1);
    });

    it('REGRESIÓN (emulador): nunca escribe `undefined`, que Firestore rechaza', () => {
        const p = planSermonPairUnification(
            borrador({ authorName: undefined, content: 'Distinto.', bibleReferences: undefined }),
            [copia('C2', d(2026, 9), { authorName: undefined, publishedAt: undefined })],
            opts,
        );
        const indefinidos = (o: Record<string, unknown>) => Object.entries(o).filter(([, v]) => v === undefined).map(([k]) => k);
        expect(indefinidos(p.survivorSet)).toEqual([]);
        expect(indefinidos(p.preservedDraft!.data)).toEqual([]);
    });

    it('REGRESIÓN (revisión): el estado sigue a la copia publicada aunque la última esté archivada', () => {
        const p = planSermonPairUnification(borrador(), [copia('C1', d(2026, 8)), copia('C2', d(2026, 9), { status: 'archived' })], opts);
        expect(p.survivorSet.status).toBe('published');
        expect(planSermonPairUnification(borrador(), [copia('C2', d(2026, 9), { status: 'draft' })], opts).survivorSet.status).toBe('draft');
    });

    it('REGRESIÓN (revisión): el proyecto vinculado en la copia no se pierde', () => {
        const p = planSermonPairUnification(borrador({ projectId: 'viejo' }), [copia('C2', d(2026, 9), { projectId: 'P' })], opts);
        expect(p.survivorSet.projectId).toBe('P');
        expect(planSermonPairUnification(borrador({ projectId: 'B' }), [copia('C2', d(2026, 9))], opts).survivorSet.projectId).toBe('B');
    });
});
