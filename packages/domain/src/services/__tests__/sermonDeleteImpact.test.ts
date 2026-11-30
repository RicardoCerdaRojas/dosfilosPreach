import { describe, it, expect } from 'vitest';
import { sermonDeleteImpact } from '../sermonDeleteImpact';

describe('sermonDeleteImpact (fase 2.6)', () => {
    it('un sermón suelto, sin nada que avisar', () => {
        expect(sermonDeleteImpact({ id: 'a', wizardProgress: undefined, isShared: false, seriesId: undefined })).toEqual({
            versions: 0, hasStudy: false, isShared: false, inSeries: false, timesPreached: 0,
        });
    });

    it('REGRESIÓN: nombra el estudio, el enlace, la serie, lo predicado y las versiones', () => {
        const i = sermonDeleteImpact(
            { id: 'a', wizardProgress: { currentStep: 3 } as never, isShared: true, seriesId: 's', preachingHistory: [{}, {}] },
            [{ id: 'v1', versionOf: 'a' }, { id: 'v2', versionOf: 'a' }, { id: 'z', versionOf: 'b' }, { id: 'a', versionOf: undefined }],
        );
        expect(i).toEqual({ versions: 2, hasStudy: true, isShared: true, inSeries: true, timesPreached: 2 });
    });

    it('REGRESIÓN (revisión): el resumen de la lista trae la cuenta, no el historial', () => {
        expect(sermonDeleteImpact({ id: 'a', wizardProgress: undefined, isShared: false, seriesId: undefined, preachingHistory: [], timesPreached: 3 }).timesPreached).toBe(3);
    });
});
