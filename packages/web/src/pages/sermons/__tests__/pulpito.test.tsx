import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SermonEntity } from '@dosfilos/domain';

const m = vi.hoisted(() => ({ sermon: null as unknown, loading: false, logPreaching: vi.fn(), getPreachSettings: vi.fn(), savePreachSettings: vi.fn() }));
vi.mock('@/hooks/use-sermons', () => ({
    useSermon: () => ({ sermon: m.sermon, loading: m.loading }),
    useInvalidateSermonList: () => vi.fn(),
}));
vi.mock('@/hooks/useSermonMarks', () => ({ useSermonMarks: () => ({ marks: [], selection: null, addMark: vi.fn(), removeMark: vi.fn(), clearAll: vi.fn() }) }));
vi.mock('@/hooks/useWakeLock', () => ({ useWakeLock: vi.fn() }));
vi.mock('@dosfilos/application', () => ({
    sermonService: { logPreaching: m.logPreaching },
    sermonMarksService: { getPreachSettings: m.getPreachSettings, savePreachSettings: m.savePreachSettings },
}));
vi.mock('@/components/sermons/SermonAnnotator', () => ({ SermonAnnotator: () => null }));
vi.mock('@/components/sermons/StudySessionPanel', () => ({ StudySessionPanel: () => null }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { PreachModePage } from '../preach';

const abrir = () =>
    render(
        <QueryClientProvider client={new QueryClient()}>
            <MemoryRouter initialEntries={['/dashboard/sermons/s1/preach']}>
                <Routes>
                    <Route path="/dashboard/sermons/:id/preach" element={<PreachModePage />} />
                    <Route path="/dashboard/sermons/:id" element={<p>DETALLE</p>} />
                    <Route path="/dashboard/sermons" element={<p>LISTA</p>} />
                </Routes>
            </MemoryRouter>
        </QueryClientProvider>,
    );

beforeEach(() => {
    vi.useRealTimers();
    m.sermon = SermonEntity.create({ id: 's1', userId: 'u1', title: 'El Dios que persigue', content: '## Intro\n\nTexto.', status: 'published' } as never);
    m.loading = false;
    m.logPreaching.mockReset().mockResolvedValue(undefined);
    m.getPreachSettings.mockReset().mockResolvedValue({});
    m.savePreachSettings.mockReset().mockResolvedValue(undefined);
});

describe('púlpito (fase 5)', () => {
    it('REGRESIÓN E10: un sermón que no existe dice «no encontrado» (antes, «Cargando…» para siempre)', () => {
        m.sermon = null;
        abrir();
        expect(screen.getByTestId('preach-not-found')).toBeTruthy();
    });

    it('un sermón con pasaje cierra con el aviso de la RVR1960, como en el detalle', () => {
        m.sermon = SermonEntity.create({ id: 's1', userId: 'u1', title: 'El Dios que persigue', content: '## Intro\n\nTexto.', status: 'published', bibleReferences: ['Jonás 1:1-3'] } as never);
        abrir();
        expect(screen.getByText(/Derechos renovados 1988, Sociedades Bíblicas Unidas\. Utilizado con permiso\./)).toBeTruthy();
    });

    it('sin pasaje no hay aviso', () => {
        abrir();
        expect(screen.queryByText(/Reina-Valera 1960™/)).toBeNull();
    });

    it('salir sin haber predicado vuelve al detalle directo', () => {
        abrir();
        fireEvent.click(screen.getByTestId('preach-exit'));
        expect(screen.getByText('DETALLE')).toBeTruthy();
    });

    it('5.2: salir después de predicar ofrece registrar, con la duración del cronómetro', async () => {
        vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
        vi.setSystemTime(new Date(2026, 11, 6, 11, 0));
        abrir();
        fireEvent.click(screen.getByTestId('preach-timer-toggle'));
        await act(async () => { vi.setSystemTime(new Date(2026, 11, 6, 11, 38, 20)); vi.advanceTimersByTime(300); });
        fireEvent.click(screen.getByTestId('preach-exit'));
        expect((screen.getByTestId('log-duration') as HTMLInputElement).value).toBe('38');
        expect((screen.getByTestId('log-date') as HTMLInputElement).value).toBe('2026-12-06');
        fireEvent.change(screen.getByTestId('log-occasion'), { target: { value: 'Culto dominical' } });
        await act(async () => { fireEvent.click(screen.getByTestId('log-submit')); });
        expect(m.logPreaching).toHaveBeenCalledWith('s1', expect.objectContaining({ durationMinutes: 38, occasion: 'Culto dominical' }));
        expect(screen.getByText('DETALLE')).toBeTruthy();
    });

    it('5.2: «Salir sin registrar» no escribe', async () => {
        vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
        vi.setSystemTime(new Date(2026, 11, 6, 11, 0));
        abrir();
        fireEvent.click(screen.getByTestId('preach-timer-toggle'));
        await act(async () => { vi.setSystemTime(new Date(2026, 11, 6, 11, 5)); vi.advanceTimersByTime(300); });
        fireEvent.click(screen.getByTestId('preach-exit'));
        fireEvent.click(screen.getByTestId('log-secondary'));
        expect(m.logPreaching).not.toHaveBeenCalled();
        expect(screen.getByText('DETALLE')).toBeTruthy();
    });

    it('5.3: la duración y la letra guardadas para este sermón se aplican al abrir', async () => {
        m.getPreachSettings.mockResolvedValue({ targetMinutes: 45, fontSize: 32 });
        abrir();
        await act(async () => {});
        expect(screen.getByTestId('preach-timer').textContent).toBe('45:00');
        expect(screen.getByTestId('preach-font-size').textContent).toBe('32px');
    });

    it('5.3: cambiar la duración la guarda para este sermón', async () => {
        abrir();
        await act(async () => {});
        fireEvent.click(screen.getByRole('button', { name: 'preachMode.timer.settings' }));
        fireEvent.change(screen.getByTestId('preach-minutes'), { target: { value: '40' } });
        await act(async () => { fireEvent.submit(screen.getByTestId('preach-minutes').closest('form')!); });
        expect(m.savePreachSettings).toHaveBeenCalledWith('s1', { targetMinutes: 40 });
        expect(screen.getByTestId('preach-timer').textContent).toBe('40:00');
    });

    it('REVISIÓN A3: la preferencia que llega tarde (wifi lento) NO reinicia el cronómetro ya corriendo', async () => {
        let llega: (v: unknown) => void = () => undefined;
        m.getPreachSettings.mockReturnValue(new Promise((r) => { llega = r; }));
        vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
        vi.setSystemTime(new Date(2026, 11, 6, 11, 0));
        abrir();
        fireEvent.click(screen.getByTestId('preach-timer-toggle'));
        await act(async () => { vi.setSystemTime(new Date(2026, 11, 6, 11, 2)); vi.advanceTimersByTime(300); });
        await act(async () => { llega({ targetMinutes: 45 }); });
        await act(async () => { vi.advanceTimersByTime(300); });
        expect(screen.getByTestId('preach-timer').textContent).toBe('28:00');
    });

    it('REVISIÓN M6: cerrar el ofrecimiento (Esc) vuelve a predicar y el cronómetro sigue', async () => {
        vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
        vi.setSystemTime(new Date(2026, 11, 6, 11, 0));
        abrir();
        fireEvent.click(screen.getByTestId('preach-timer-toggle'));
        await act(async () => { vi.setSystemTime(new Date(2026, 11, 6, 11, 5)); vi.advanceTimersByTime(300); });
        fireEvent.click(screen.getByTestId('preach-exit'));
        await act(async () => { fireEvent.keyDown(screen.getByTestId('log-date'), { key: 'Escape' }); });
        expect(screen.queryByText('DETALLE')).toBeNull();
        await act(async () => { vi.setSystemTime(new Date(2026, 11, 6, 11, 6)); vi.advanceTimersByTime(300); });
        expect(screen.getByTestId('preach-timer').textContent).toBe('24:00');
        expect(m.logPreaching).not.toHaveBeenCalled();
    });
});

