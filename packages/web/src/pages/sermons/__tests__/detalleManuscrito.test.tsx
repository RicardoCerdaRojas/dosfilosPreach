import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SermonEntity } from '@dosfilos/domain';

const t = (k: string, o?: Record<string, unknown>) => (o ? `${k}:${Object.values(o).join('|')}` : k);
const m = vi.hoisted(() => ({ sermon: null as unknown, family: null as unknown, publish: vi.fn(), replace: vi.fn(), log: vi.fn() }));
vi.mock('@/hooks/use-sermons', () => ({
    useSermon: () => ({ sermon: m.sermon, loading: false, fresh: true, mutate: vi.fn() }),
    useSermonFamily: () => ({ family: m.family, loading: false }),
    useDeleteSermon: () => ({ deleteSermon: vi.fn(), loading: false }),
    useSermonStatusAction: () => ({ run: vi.fn(), loading: false }),
    useInvalidateSermonList: () => vi.fn(),
    useSermonSchedule: () => ({ save: vi.fn(), saving: false }),
    useSermonPassage: () => ({ save: vi.fn(), saving: false }),
    useSermonQuickEdits: () => ({ saving: false, setSeries: vi.fn(), setOccasion: vi.fn() }),
}));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'u1' } }) }));
vi.mock('@/hooks/useSermonPublishFlow', () => ({ useSermonPublishFlow: () => ({ busy: false, publish: m.publish }) }));
vi.mock('@/components/sermons/SermonAnnotator', () => ({ SermonAnnotator: () => null }));
vi.mock('@/components/sermons/PastoralSeedAuditPanel', () => ({ PastoralSeedAuditPanel: () => null }));
vi.mock('@/components/sermons/FidelityReviewPanel', () => ({ FidelityReviewPanel: () => null }));
vi.mock('@/components/sermons/SermonRepurposeSection', () => ({ SermonRepurposeSection: () => null }));
vi.mock('@/components/sermons/SermonPublishDialogs', () => ({ SermonPublishDialogs: () => null }));
vi.mock('@/components/sermons/SermonPlanLinkDialog', () => ({ SermonPlanLinkDialog: () => null }));
vi.mock('@dosfilos/application', () => ({
    exportService: {},
    sermonService: { replacePreachingLog: m.replace, logPreaching: m.log },
    seriesService: { getSeries: vi.fn().mockResolvedValue({ id: 'jonas', title: 'Jonás: el Dios que persigue' }), getUserSeries: vi.fn().mockResolvedValue([]) },
}));
vi.mock('@/components/ui/sidebar', () => ({ useSidebar: () => ({ setOpen: vi.fn(), open: true, isMobile: false }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t, i18n: { language: 'es' } }) }));
vi.mock('@/i18n', () => ({ useTranslation: () => ({ t, i18n: { language: 'es' } }) }));

import { SermonDetailPage } from '../detail';

const sermon = (o: Record<string, unknown> = {}) =>
    SermonEntity.create({
        id: 's1', userId: 'u1', title: 'El Dios que persigue al rebelde', status: 'draft',
        content: 'Intro.\n\n> **Jonás 1:3** — Y Jonás se levantó para huir.\n\nMás.\n\n> Dios no se cansa de buscarte.',
        bibleReferences: ['Jonás 1:1-3'], updatedAt: new Date(2026, 10, 1), ...o,
    } as never);

function abrir() {
    render(
        <QueryClientProvider client={new QueryClient()}>
            <MemoryRouter initialEntries={['/dashboard/sermons/s1']}>
                <Routes>
                    <Route path="/dashboard/sermons/:id" element={<SermonDetailPage />} />
                    <Route path="/dashboard/sermons/:id/preach" element={<p>PULPITO</p>} />
                </Routes>
            </MemoryRouter>
        </QueryClientProvider>,
    );
}

beforeEach(() => {
    m.sermon = sermon();
    m.family = null;
    m.publish.mockReset();
    m.replace.mockReset().mockResolvedValue(undefined);
    m.log.mockReset().mockResolvedValue(undefined);
    try { window.localStorage.clear(); } catch { /* */ }
});

describe('detalle como manuscrito (fase 4)', () => {
    it('4.1: cada cita con su semántica (pasaje y frase destacada), sin la raya del pasaje', () => {
        abrir();
        const citas = document.querySelectorAll('blockquote');
        expect([...citas].map((c) => c.getAttribute('data-quote-kind'))).toEqual(['passage', 'highlight']);
        expect(citas[0]!.textContent).not.toContain('—');
    });

    it('4.1: las referencias son botones con nombre, sin emoji', () => {
        abrir();
        const refs = screen.getAllByTestId('sermon-bible-ref');
        expect(refs.length).toBeGreaterThan(0);
        expect(refs.every((r) => r.tagName === 'BUTTON' && !r.textContent!.includes('📖'))).toBe(true);
    });

    it('4.2: el estado se dice UNA vez (en la barra) y la fecha es la de predicación, no la de edición', () => {
        m.sermon = sermon({ scheduledDate: new Date(2099, 11, 6) });
        abrir();
        expect(screen.getAllByTestId('sermon-status-chip')).toHaveLength(1);
        const cabecera = screen.getByTestId('sermon-manuscript-header');
        expect(cabecera.textContent).toContain('manuscript.scheduled');
        expect(cabecera.textContent).toContain('2099');
        expect(cabecera.textContent).not.toContain('2026');
    });

    it('4.3: «Publicar» y «Predicar» a la vista; Publicar solo en borradores', async () => {
        abrir();
        await userEvent.click(screen.getByTestId('sermon-toolbar-publish'));
        expect(m.publish).toHaveBeenCalled();
        await userEvent.click(screen.getByTestId('sermon-toolbar-preach'));
        expect(screen.getByText('PULPITO')).toBeTruthy();
    });

    it('4.3: un publicado no ofrece Publicar', () => {
        m.sermon = sermon({ status: 'published' });
        abrir();
        expect(screen.queryByTestId('sermon-toolbar-publish')).toBeNull();
    });

    it('4.3: todos los botones de la barra tienen nombre', () => {
        abrir();
        const barra = screen.getByTestId('sermon-detail-toolbar');
        for (const b of within(barra).getAllByRole('button')) {
            expect(b.getAttribute('aria-label') || b.textContent?.trim()).toBeTruthy();
        }
        expect(within(barra).getByRole('link', { name: 'toolbar.back' })).toBeTruthy();
    });

    it('REGRESIÓN: «Compartir» del menú abre el diálogo', async () => {
        abrir();
        await userEvent.click(screen.getByTestId('sermon-actions-menu'));
        await userEvent.click(screen.getByTestId('sermon-menu-share'));
        expect(screen.getByRole('dialog')).toBeTruthy();
    });

    it('4.3: el historial y registrar la predicación están en el menú', async () => {
        abrir();
        await userEvent.click(screen.getByTestId('sermon-actions-menu'));
        expect(screen.getByTestId('sermon-menu-history')).toBeTruthy();
        expect(screen.getByTestId('sermon-menu-logPreaching')).toBeTruthy();
    });

    it('REGRESIÓN 4.3: el título fijo aparece al desplazar el CONTENEDOR (antes escuchaba la ventana y nunca aparecía)', () => {
        abrir();
        const titulo = screen.getByTestId('sermon-toolbar-title');
        expect(titulo.className).toContain('opacity-0');
        const scroll = screen.getByTestId('sermon-detail-scroll');
        Object.defineProperty(scroll, 'scrollTop', { value: 400, configurable: true });
        fireEvent.scroll(scroll);
        expect(screen.getByTestId('sermon-toolbar-title').className).toContain('opacity-100');
    });

    it('4.3: el tamaño de letra se recuerda al volver a abrir', async () => {
        abrir();
        await userEvent.click(screen.getByRole('button', { name: 'toolbar.fontLarger' }));
        await userEvent.click(screen.getByRole('button', { name: 'toolbar.fontLarger' }));
        expect((screen.getByTestId('sermon-manuscript-body') as HTMLElement).style.fontSize).toBe('20px');
        document.body.innerHTML = '';
        abrir();
        expect((screen.getByTestId('sermon-manuscript-body') as HTMLElement).style.fontSize).toBe('20px');
    });

    it('REVISIÓN: fecha pasada sin predicación registrada dice «Programado», no «Para predicar»', () => {
        m.sermon = sermon({ scheduledDate: new Date(2020, 0, 5) });
        abrir();
        const cabecera = screen.getByTestId('sermon-manuscript-header').textContent!;
        expect(cabecera).toContain('manuscript.scheduledPast');
        expect(cabecera).not.toContain('manuscript.scheduled:');
    });

    it('REVISIÓN: predicado en la fecha programada dice «Predicado»', () => {
        m.sermon = sermon({ scheduledDate: new Date(2020, 0, 5), preachingHistory: [{ date: new Date(2020, 0, 5, 11), location: '', durationMinutes: 40 }] });
        abrir();
        expect(screen.getByTestId('sermon-manuscript-header').textContent).toContain('manuscript.preached');
    });

    it('REVISIÓN: con las notas abiertas la letra vuelve a 18 (la tinta se dibujó a ese tamaño)', async () => {
        abrir();
        await userEvent.click(screen.getByRole('button', { name: 'toolbar.fontLarger' }));
        expect((screen.getByTestId('sermon-manuscript-body') as HTMLElement).style.fontSize).toBe('19px');
        await userEvent.click(screen.getByRole('button', { name: 'toolbar.notes' }));
        expect((screen.getByTestId('sermon-manuscript-body') as HTMLElement).style.fontSize).toBe('18px');
        expect((screen.getByRole('button', { name: 'toolbar.fontLarger' }) as HTMLButtonElement).disabled).toBe(true);
    });

    it('4.2: la serie va arriba del título', async () => {
        m.sermon = sermon({ seriesId: 'jonas' });
        abrir();
        expect(await screen.findByText(/manuscript\.seriesEyebrow:Jonás/)).toBeTruthy();
    });

    describe('5.2: corregir y borrar registros del historial', () => {
        const viejo = { date: new Date(2026, 7, 29, 11), location: 'Iglesia Central', durationMinutes: 40 };
        const nuevo = { date: new Date(2026, 10, 29, 11), location: 'Retiro', durationMinutes: 35, occasion: 'Jóvenes' };

        it('borrar pide confirmación y borra ESE registro', async () => {
            m.sermon = sermon({ preachingHistory: [viejo, nuevo] });
            abrir();
            await userEvent.click(screen.getByTestId('sermon-actions-menu'));
            await userEvent.click(screen.getByTestId('sermon-menu-history'));
            // Lo más reciente primero: el índice 1 es el de agosto.
            await userEvent.click(screen.getByTestId('history-delete-1'));
            expect(m.replace).not.toHaveBeenCalled();
            await userEvent.click(screen.getByTestId('history-confirm-delete-1'));
            expect(m.replace).toHaveBeenCalledWith('s1', viejo, null);
        });

        it('corregir abre el formulario con el registro y guarda el cambio', async () => {
            m.sermon = sermon({ preachingHistory: [nuevo] });
            abrir();
            await userEvent.click(screen.getByTestId('sermon-actions-menu'));
            await userEvent.click(screen.getByTestId('sermon-menu-history'));
            await userEvent.click(screen.getByTestId('history-edit-0'));
            expect((screen.getByTestId('log-occasion') as HTMLInputElement).value).toBe('Jóvenes');
            await userEvent.clear(screen.getByTestId('log-location'));
            await userEvent.type(screen.getByTestId('log-location'), 'Campamento');
            await userEvent.click(screen.getByTestId('log-submit'));
            expect(m.replace).toHaveBeenCalledWith('s1', nuevo, expect.objectContaining({ location: 'Campamento', occasion: 'Jóvenes', durationMinutes: 35 }));
            expect(m.log).not.toHaveBeenCalled();
        });
    });
});

