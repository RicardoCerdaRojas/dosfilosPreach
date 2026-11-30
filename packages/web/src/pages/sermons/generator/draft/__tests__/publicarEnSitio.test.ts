import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { sermonContentFingerprint } from '@dosfilos/domain';

/**
 * Fase 2 (D2): el asistente publica el MISMO sermón que el editor corrige.
 * Antes publicaba una copia aparte; ahora no puede pisar lo corregido en el
 * editor sin preguntar, y publicar un sermón ya publicado es actualizarlo.
 */
const m = vi.hoisted(() => ({
    getSermon: vi.fn(),
    saveWizardRendering: vi.fn(),
    publishSermon: vi.fn(),
    attempt: vi.fn(),
    confirm: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    navigate: vi.fn(),
    reset: vi.fn(),
}));
vi.mock('@dosfilos/application', () => ({
    sermonService: { getSermon: m.getSermon, saveWizardRendering: m.saveWizardRendering, publishSermon: m.publishSermon },
    exegesisService: { verifySermonCitations: { execute: vi.fn() } },
}));
vi.mock('@/hooks/useSermonContraScan', () => ({ useSermonContraScan: () => ({ attempt: m.attempt }) }));
vi.mock('@/hooks/useConfirm', () => ({ useConfirm: () => ({ confirm: m.confirm, confirmDialog: null }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => m.navigate }));
vi.mock('sonner', () => ({ toast: { info: m.info, success: m.success, error: m.error } }));

import { useDraftPublishing } from '../useDraftPublishing';

const t = ((k: string) => k) as never;
const RENDER = 'Texto nuevo del asistente.';

function hook() {
    return renderHook(() =>
        useDraftPublishing({
            draft: { title: 'La huida', pastoralSeed: { centralIdea: 'Dios persigue al que huye.' } },
            exegesis: { passage: 'Jonás 1:4-16', keyWords: [] },
            sermonId: 'b1',
            userId: 'u1',
            getFullContent: () => RENDER,
            reset: m.reset,
            t,
        }),
    ).result;
}

const guardado = (content: string, extra: object = {}) => ({ id: 'b1', status: 'draft', content, wizardProgress: { currentStep: 3 }, ...extra });

beforeEach(() => {
    Object.values(m).forEach((f) => f.mockReset());
    m.saveWizardRendering.mockResolvedValue({});
});

describe('useDraftPublishing — publicar en el mismo sermón', () => {
    it('primera vez: guarda el texto ANTES de las compuertas y no pregunta', async () => {
        m.getSermon.mockResolvedValue(guardado(''));
        const r = hook();
        await act(() => r.current.publicar());
        expect(m.confirm).not.toHaveBeenCalled();
        expect(m.saveWizardRendering).toHaveBeenCalledWith('b1', expect.objectContaining({ content: RENDER }), { keepContent: false });
        expect(m.saveWizardRendering.mock.invocationCallOrder[0]!).toBeLessThan(m.attempt.mock.invocationCallOrder[0]!);
        expect(m.attempt).toHaveBeenCalledWith('b1', 'Dios persigue al que huye.');
    });

    it('el texto es el que escribió el asistente la última vez: se reemplaza sin preguntar', async () => {
        m.getSermon.mockResolvedValue(guardado('Viejo.', { wizardProgress: { currentStep: 3, renderedFingerprint: sermonContentFingerprint('Viejo.') } }));
        const r = hook();
        await act(() => r.current.publicar());
        expect(m.confirm).not.toHaveBeenCalled();
        expect(m.saveWizardRendering).toHaveBeenCalledWith('b1', expect.anything(), { keepContent: false });
    });

    it('REGRESIÓN: corregido en el editor → pregunta; «Conservar» no toca el texto y sigue', async () => {
        m.getSermon.mockResolvedValue(guardado('Corregido en el editor.', { wizardProgress: { currentStep: 3, renderedFingerprint: sermonContentFingerprint('Viejo.') } }));
        m.confirm.mockResolvedValue(false);
        const r = hook();
        await act(() => r.current.publicar());
        expect(m.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'drafting.editedOutside.title' }));
        expect(m.saveWizardRendering).toHaveBeenCalledWith('b1', expect.anything(), { keepContent: true });
        expect(m.attempt).toHaveBeenCalled();
    });

    it('«Reemplazar» escribe el texto del asistente', async () => {
        m.getSermon.mockResolvedValue(guardado('Corregido en el editor.'));
        m.confirm.mockResolvedValue(true);
        const r = hook();
        await act(() => r.current.publicar());
        expect(m.saveWizardRendering).toHaveBeenCalledWith('b1', expect.anything(), { keepContent: false });
    });

    it('REGRESIÓN (revisión): ya publicado → pasa por las MISMAS revisiones y al final no vuelve a publicar', async () => {
        m.getSermon.mockResolvedValue(guardado('', { status: 'published' }));
        const r = hook();
        await act(() => r.current.publicar());
        expect(m.saveWizardRendering).toHaveBeenCalled();
        expect(m.attempt).toHaveBeenCalledWith('b1', 'Dios persigue al que huye.');
        await act(() => r.current.publicarAhora());
        expect(m.publishSermon).not.toHaveBeenCalled();
        expect(m.success).toHaveBeenCalledWith('drafting.success.updatedPublished');
        expect(m.navigate).toHaveBeenCalledWith('/dashboard/sermons/b1');
    });

    it('archivado: guarda el texto, no pasa a las compuertas y dice cómo seguir', async () => {
        m.getSermon.mockResolvedValue(guardado('', { status: 'archived' }));
        const r = hook();
        await act(() => r.current.publicar());
        expect(m.saveWizardRendering).toHaveBeenCalled();
        expect(m.attempt).not.toHaveBeenCalled();
        expect(m.info).toHaveBeenCalledWith('drafting.errors.archived');
    });

    it('si no se pudo guardar el texto, no pasa a las compuertas', async () => {
        m.getSermon.mockResolvedValue(guardado(''));
        m.saveWizardRendering.mockRejectedValue(new Error('x'));
        const r = hook();
        await act(() => r.current.publicar());
        expect(m.attempt).not.toHaveBeenCalled();
        expect(m.error).toHaveBeenCalled();
    });

    it('tras las compuertas publica el MISMO sermón y abre su página', async () => {
        m.publishSermon.mockResolvedValue({});
        const r = hook();
        await act(() => r.current.publicarAhora());
        expect(m.publishSermon).toHaveBeenCalledWith('b1');
        expect(m.navigate).toHaveBeenCalledWith('/dashboard/sermons/b1');
        expect(m.reset).toHaveBeenCalled();
    });

    it('guardar y salir también protege lo corregido', async () => {
        m.getSermon.mockResolvedValue(guardado('Corregido.'));
        m.confirm.mockResolvedValue(false);
        const r = hook();
        await act(() => r.current.guardarYSalir());
        expect(m.saveWizardRendering).toHaveBeenCalledWith('b1', expect.anything(), { keepContent: true });
        expect(m.navigate).toHaveBeenCalledWith('/dashboard');
    });
});
