import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SermonSeriesEntity } from '@dosfilos/domain';

/** D6 (fase 2.7): asociar un sermón a una perícopa del plan desde el sermón. */
const repo = vi.hoisted(() => ({ findById: vi.fn(), update: vi.fn() }));
const sermones = vi.hoisted(() => ({ getSermon: vi.fn(), updateSermon: vi.fn(), setSeriesId: vi.fn() }));

vi.mock('@dosfilos/infrastructure', () => {
    class Nada {}
    return {
        FirebaseSeriesRepository: class { findById = repo.findById; update = repo.update; },
        FirestoreExpositoryAssistantCacheRepository: Nada,
        GeminiExpositoryAssistant: Nada,
        GeminiPericopeDetector: Nada,
        GeminiPlanGenerator: Nada,
        EXPOSITORY_PIPELINE_VERSION: 'test',
        MorphhbOriginalLanguageProvider: Nada,
        RVR1960Repository: Nada,
        ASVRepository: Nada,
        SBLGNTBibleProvider: Nada,
    };
});
vi.mock('../ExegesisService', () => ({ exegesisService: {} }));
vi.mock('../SermonService', () => ({ sermonService: sermones }));
vi.mock('../LibraryService', () => ({ LibraryService: class {} }));

import { SeriesService } from '../SeriesService';

const fecha = new Date('2026-12-07T12:00:00Z');
const serie = (plan: object[], draftIds: string[] = []) =>
    SermonSeriesEntity.create({ id: 'S', userId: 'u1', title: 'Jonás', description: '', startDate: new Date(), draftIds, metadata: { plannedSermons: plan } } as never);

beforeEach(() => {
    Object.values(repo).forEach((f) => f.mockReset());
    Object.values(sermones).forEach((f) => f.mockReset());
    repo.update.mockImplementation(async (s: unknown) => s);
});

describe('SeriesService.linkSermonToPericope', () => {
    it('escribe la perícopa y pone la serie y la fecha en el sermón que no tenía', async () => {
        repo.findById.mockResolvedValue(serie([{ id: 'p1', week: 1, title: 'T', description: '', passage: 'Jonás 1', scheduledDate: fecha }]));
        sermones.getSermon.mockResolvedValue({ id: 'yo', scheduledDate: undefined });
        const r = await new SeriesService().linkSermonToPericope('S', 'p1', 'yo');
        expect(r.replaced).toBeNull();
        const guardada = repo.update.mock.calls[0]![0];
        expect(guardada.metadata.plannedSermons[0].draftId).toBe('yo');
        expect(guardada.draftIds).toContain('yo');
        expect(sermones.updateSermon).toHaveBeenCalledWith('yo', { seriesId: 'S', scheduledDate: fecha });
    });

    it('no pisa la fecha que el sermón ya tenía', async () => {
        repo.findById.mockResolvedValue(serie([{ id: 'p1', week: 1, title: 'T', description: '', passage: 'x', scheduledDate: fecha }]));
        sermones.getSermon.mockResolvedValue({ id: 'yo', scheduledDate: new Date('2026-01-01') });
        await new SeriesService().linkSermonToPericope('S', 'p1', 'yo');
        expect(sermones.updateSermon).toHaveBeenCalledWith('yo', { seriesId: 'S' });
    });

    it('REGRESIÓN: el reemplazado sale de la serie (si no, la serie lo seguía contando)', async () => {
        repo.findById.mockResolvedValue(serie([{ id: 'p1', week: 1, title: 'T', description: '', passage: 'x', draftId: 'otro' }], ['otro']));
        sermones.getSermon.mockImplementation(async (id: string) => (id === 'otro' ? { id, seriesId: 'S' } : { id }));
        const r = await new SeriesService().linkSermonToPericope('S', 'p1', 'yo');
        expect(r.replaced).toBe('otro');
        expect(sermones.updateSermon).toHaveBeenCalledWith('otro', { seriesId: null });
    });

    it('REGRESIÓN (revisión): asociado a OTRA serie, sale del plan de la anterior', async () => {
        const nueva = serie([{ id: 'p1', week: 1, title: 'T', description: '', passage: 'x' }]);
        const vieja = SermonSeriesEntity.create({ id: 'V', userId: 'u1', title: 'Vieja', description: '', startDate: new Date(), draftIds: ['yo'], sermonIds: ['yo'], metadata: { plannedSermons: [{ id: 'q1', week: 1, title: 'Q', description: '', passage: 'y', draftId: 'yo' }] } } as never);
        repo.findById.mockImplementation(async (id: string) => (id === 'S' ? nueva : vieja));
        sermones.getSermon.mockResolvedValue({ id: 'yo', seriesId: 'V' });
        await new SeriesService().linkSermonToPericope('S', 'p1', 'yo');
        const guardadaVieja = repo.update.mock.calls.map((c) => c[0]).find((x: { id: string }) => x.id === 'V');
        expect(guardadaVieja.draftIds).toEqual([]);
        expect(guardadaVieja.sermonIds).toEqual([]);
        expect(guardadaVieja.metadata.plannedSermons[0].draftId).toBeUndefined();
    });
});

describe('SeriesService.assignSermonToSeries (fases 6.4 y 6.5)', () => {
    const otra = (plan: object[], sermonIds: string[] = []) =>
        SermonSeriesEntity.create({ id: 'VIEJA', userId: 'u1', title: 'Rut', description: '', startDate: new Date(), sermonIds, metadata: { plannedSermons: plan } } as never);

    it('entra a la serie nueva y sale del plan de la anterior', async () => {
        repo.findById.mockImplementation(async (id: string) => (id === 'S' ? serie([]) : otra([{ id: 'p9', week: 1, title: 'T', description: '', passage: 'Rut 1', draftId: 'yo' }], ['yo'])));
        sermones.getSermon.mockResolvedValue({ id: 'yo', seriesId: 'VIEJA' });
        await new SeriesService().assignSermonToSeries('S', 'yo');
        const escritas = repo.update.mock.calls.map((c) => c[0]);
        const vieja = escritas.find((x) => x.id === 'VIEJA');
        const nueva = escritas.find((x) => x.id === 'S');
        expect(vieja.sermonIds).not.toContain('yo');
        expect(vieja.metadata.plannedSermons[0].draftId).toBeUndefined();
        expect(nueva.sermonIds).toContain('yo');
        expect(sermones.setSeriesId).toHaveBeenCalledWith('yo', 'S');
    });

    it('sacar de la serie (null) no agrega a ninguna', async () => {
        repo.findById.mockResolvedValue(otra([], ['yo']));
        sermones.getSermon.mockResolvedValue({ id: 'yo', seriesId: 'VIEJA' });
        await new SeriesService().assignSermonToSeries(null, 'yo');
        expect(repo.update).toHaveBeenCalledTimes(1);
        expect(sermones.setSeriesId).toHaveBeenCalledWith('yo', null);
    });

    it('REGRESIÓN (revisión): si la serie nueva ya no existe, no toca la vieja', async () => {
        repo.findById.mockImplementation(async (id: string) => (id === 'S' ? null : otra([{ id: 'p9', week: 1, title: 'T', description: '', passage: 'Rut 1', draftId: 'yo' }], ['yo'])));
        sermones.getSermon.mockResolvedValue({ id: 'yo', seriesId: 'VIEJA' });
        await expect(new SeriesService().assignSermonToSeries('S', 'yo')).rejects.toThrow('Serie no encontrada');
        expect(repo.update).not.toHaveBeenCalled();
        expect(sermones.setSeriesId).not.toHaveBeenCalled();
    });

    it('si ya está en esa serie, no escribe', async () => {
        sermones.getSermon.mockResolvedValue({ id: 'yo', seriesId: 'S' });
        await new SeriesService().assignSermonToSeries('S', 'yo');
        expect(repo.update).not.toHaveBeenCalled();
        expect(sermones.setSeriesId).not.toHaveBeenCalled();
    });
});
