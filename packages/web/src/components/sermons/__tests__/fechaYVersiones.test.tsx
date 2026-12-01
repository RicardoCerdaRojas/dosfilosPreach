import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { SermonEntity } from '@dosfilos/domain';

const t = (k: string, o?: Record<string, unknown>) => (o && 'count' in o ? `${k}:${o.count}` : k);
vi.mock('@/i18n', () => ({ useTranslation: () => ({ t, i18n: { language: 'es' } }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t, i18n: { language: 'es' } }) }));
vi.mock('@/i18n', () => ({ useTranslation: () => ({ t, i18n: { language: 'es' } }) }));
const m = vi.hoisted(() => ({ save: vi.fn(), savePassage: vi.fn(), setSeries: vi.fn(), setOccasion: vi.fn(), getUserSeries: vi.fn() }));
vi.mock('@/hooks/use-sermons', () => ({
    useSermonSchedule: () => ({ save: m.save, saving: false }),
    useSermonPassage: () => ({ save: m.savePassage, saving: false }),
    useSermonQuickEdits: () => ({ saving: false, setSeries: m.setSeries, setOccasion: m.setOccasion }),
}));
vi.mock('@dosfilos/application', () => ({ seriesService: { getUserSeries: m.getUserSeries }, sermonService: { getSermon: vi.fn().mockResolvedValue({ title: 'El original' }) } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { SermonScheduleControl } from '../SermonScheduleControl';
import { SermonDetailMeta } from '@/pages/sermons/components/detail/SermonDetailMeta';
import { formatEditedAgo, formatSermonDay, sermonDayInputValue } from '@/lib/sermonDates';
import { sermonRefs } from '@/pages/sermons/utils/sermonRefs';

const s = (o: Record<string, unknown>) =>
    SermonEntity.createSummary({ userId: 'u1', title: 'Un sermón de prueba', bibleReferences: ['Jonás 1:1'], tags: [], status: 'published', updatedAt: new Date(2026, 9, 1), createdAt: new Date(2026, 9, 1), ...o } as never);

beforeEach(() => {
    m.save.mockReset().mockResolvedValue(undefined);
    m.savePassage.mockReset().mockResolvedValue(undefined);
    m.setSeries.mockReset().mockResolvedValue(undefined);
    m.setOccasion.mockReset().mockResolvedValue(undefined);
    m.getUserSeries.mockReset().mockResolvedValue([{ id: 'S1', title: 'Jonás' }, { id: 'S2', title: 'Rut' }]);
});

describe('fecha de predicación (fase 3.1)', () => {
    it('sin fecha: ofrece ponerla y guarda el DÍA elegido', async () => {
        const onSaved = vi.fn();
        render(<SermonScheduleControl sermonId="s1" scheduledDate={undefined} onSaved={onSaved} />);
        expect(screen.getByTestId('sermon-schedule-trigger').textContent).toContain('schedule.set');
        await userEvent.click(screen.getByTestId('sermon-schedule-trigger'));
        await userEvent.type(screen.getByTestId('sermon-schedule-input'), '2026-12-06');
        await userEvent.click(screen.getByTestId('sermon-schedule-save'));
        expect(m.save).toHaveBeenCalledWith('s1', '2026-12-06');
        expect(onSaved).toHaveBeenCalled();
    });

    it('REGRESIÓN: una fecha vieja a medianoche UTC abre con SU día (no el sábado)', async () => {
        render(<SermonScheduleControl sermonId="s1" scheduledDate={new Date(Date.UTC(2026, 11, 6))} />);
        await userEvent.click(screen.getByTestId('sermon-schedule-trigger'));
        expect((screen.getByTestId('sermon-schedule-input') as HTMLInputElement).value).toBe('2026-12-06');
    });

    it('una fecha guardada de noche abre con su día local (no el día UTC)', async () => {
        render(<SermonScheduleControl sermonId="s1" scheduledDate={new Date(2026, 11, 6, 23, 30)} />);
        await userEvent.click(screen.getByTestId('sermon-schedule-trigger'));
        expect((screen.getByTestId('sermon-schedule-input') as HTMLInputElement).value).toBe('2026-12-06');
    });

    it('con fecha: se puede quitar', async () => {
        render(<SermonScheduleControl sermonId="s1" scheduledDate={new Date(2026, 11, 6)} />);
        await userEvent.click(screen.getByTestId('sermon-schedule-trigger'));
        await userEvent.click(screen.getByTestId('sermon-schedule-remove'));
        expect(m.save).toHaveBeenCalledWith('s1', null);
    });

    it('si falla, el panel queda abierto para reintentar', async () => {
        m.save.mockRejectedValue(new Error('x'));
        render(<SermonScheduleControl sermonId="s1" scheduledDate={new Date(2026, 11, 6)} />);
        await userEvent.click(screen.getByTestId('sermon-schedule-trigger'));
        await userEvent.click(screen.getByTestId('sermon-schedule-save'));
        expect(m.save).toHaveBeenCalled();
        expect(screen.getByTestId('sermon-schedule-input')).toBeTruthy();
    });
});

describe('versiones en el detalle (fase 3; consulta propia en la fase 4)', () => {
    const raiz = s({ id: 'r', title: 'El Dios que persigue al rebelde' });
    const v2 = s({ id: 'v2', versionOf: 'r', status: 'archived', versionLabel: 'Texto del estudio antes de unificar', createdAt: new Date(2026, 10, 30) });
    const otro = s({ id: 'x', title: 'Otro sermón distinto' });

    it('REGRESIÓN: el fundador no encontraba las versiones; el original las muestra', async () => {
        render(<MemoryRouter><SermonDetailMeta sermon={raiz} family={{ root: raiz, versions: [v2] }} /></MemoryRouter>);
        await userEvent.click(screen.getByTestId('sermon-versions-trigger'));
        const lista = screen.getByTestId('sermon-versions-list');
        expect(within(lista).getAllByRole('listitem')).toHaveLength(2);
        expect(within(lista).getByRole('link', { name: /Texto del estudio/ }).getAttribute('href')).toBe('/dashboard/sermons/v2');
        // El que se mira no es enlace.
        expect(within(lista).getByText('versions.original').closest('[aria-current="page"]')).toBeTruthy();
    });

    it('desde una versión también se ve la familia, con el original enlazado', async () => {
        render(<MemoryRouter><SermonDetailMeta sermon={v2} family={{ root: raiz, versions: [v2] }} /></MemoryRouter>);
        await userEvent.click(screen.getByTestId('sermon-versions-trigger'));
        const lista = screen.getByTestId('sermon-versions-list');
        expect(within(lista).getByRole('link', { name: /versions\.original/ }).getAttribute('href')).toBe('/dashboard/sermons/r');
    });

    it('sin versiones (o sin respuesta de la consulta), no hay chip', () => {
        const { unmount } = render(<MemoryRouter><SermonDetailMeta sermon={otro} family={{ root: otro, versions: [] }} /></MemoryRouter>);
        expect(screen.queryByTestId('sermon-versions-trigger')).toBeNull();
        unmount();
        render(<MemoryRouter><SermonDetailMeta sermon={otro} family={null} /></MemoryRouter>);
        expect(screen.queryByTestId('sermon-versions-trigger')).toBeNull();
    });

    it('4.5: de dónde viene — estudio, trabajo exegético, conversación y borrador anterior', () => {
        const conOrigen = s({ id: 'o', wizardProgress: { currentStep: 3 }, sourcePaperId: 'p1', sourceFacultySessionId: 'f1', sourceSermonId: 'b1' });
        render(<MemoryRouter><SermonDetailMeta sermon={conOrigen} family={null} /></MemoryRouter>);
        expect(screen.getByTestId('sermon-origin-study').getAttribute('href')).toBe('/dashboard/sermons/generate?id=o');
        expect(screen.getByTestId('sermon-origin-paper').getAttribute('href')).toBe('/dashboard/exegesis/p1');
        expect(screen.getByTestId('sermon-origin-faculty').getAttribute('href')).toBe('/dashboard/faculty/f1');
        expect(screen.getByTestId('sermon-origin-draft').getAttribute('href')).toBe('/dashboard/sermons/b1');
    });

    it('sin origen, no hay renglón', () => {
        render(<MemoryRouter><SermonDetailMeta sermon={otro} family={null} /></MemoryRouter>);
        expect(screen.queryByTestId('sermon-origin-links')).toBeNull();
    });
});

describe('fechas y pasajes para mostrar', () => {
    const HOY = new Date(2026, 10, 30, 10);
    it('día corto, con año solo si no es este', () => {
        expect(formatSermonDay(new Date(Date.UTC(2026, 11, 6)), 'es', HOY)).toMatch(/6/);
        expect(formatSermonDay(new Date(Date.UTC(2027, 0, 3)), 'es', HOY)).toMatch(/2027/);
        expect(formatSermonDay(undefined, 'es', HOY)).toBeNull();
        expect(sermonDayInputValue(undefined)).toBe('');
    });
    it('cuánto hace que se editó', () => {
        expect(formatEditedAgo(new Date(2026, 10, 30, 8), 'es', HOY)).toBe('hoy');
        expect(formatEditedAgo(new Date(2026, 10, 29, 23), 'es', HOY)).toBe('ayer');
        expect(formatEditedAgo(new Date(2026, 10, 20), 'es', HOY)).toMatch(/semana/);
        expect(formatEditedAgo(new Date(2026, 7, 1), 'es', HOY)).toMatch(/mes/);
        expect(formatEditedAgo(new Date(2024, 7, 1), 'es', HOY)).toMatch(/año/);
    });
    it('pasajes: separa los guardados juntos, sin romper «3:16, 18»', () => {
        expect(sermonRefs(['Juan 3:16, 18'])).toEqual({ preview: 'Juan 3:16, 18', full: 'Juan 3:16, 18', count: 1 });
        expect(sermonRefs(['Rut 1:1; Rut 2:1, Rut 3:1']).count).toBe(3);
        expect(sermonRefs(['Rut 1:1; Rut 2:1, Rut 3:1']).preview).toBe('Rut 1:1; Rut 2:1 +1');
        expect(sermonRefs(undefined).preview).toBe('');
    });
});

describe('agregar pasaje desde el detalle (fase 4, pedido del fundador)', () => {
    const sinPasaje = s({ id: 'p', title: 'El Dios que Persigue al Rebelde: Jonás 1:1-3', bibleReferences: [], content: 'Texto.' });

    it('REGRESIÓN: «Falta: pasaje» no decía dónde; ahora hay «Agregar pasaje» con la propuesta ya puesta', async () => {
        render(<MemoryRouter><SermonDetailMeta sermon={sinPasaje} family={null} /></MemoryRouter>);
        // El aviso no repite lo que el botón ya dice.
        expect(screen.queryByTestId('sermon-gaps')?.textContent ?? '').not.toContain('gaps.noPassage');
        await userEvent.click(screen.getByTestId('sermon-passage-trigger'));
        expect(screen.getByTestId('sermon-passage-result').textContent).toBe('Jonás 1:1-3');
        expect(screen.getByTestId('sermon-passage-help').textContent).toBe('passage.suggestedHint');
        await userEvent.click(screen.getByTestId('sermon-passage-save'));
        expect(m.savePassage).toHaveBeenCalledWith('p', ['Jonás 1:1-3']);
    });

    it('6.1: lo escrito suelto se guarda en la forma de la app', async () => {
        render(<MemoryRouter><SermonDetailMeta sermon={sinPasaje} family={null} /></MemoryRouter>);
        await userEvent.click(screen.getByTestId('sermon-passage-trigger'));
        const input = screen.getByPlaceholderText('setup.passage.inputPlaceholder');
        await userEvent.clear(input);
        await userEvent.type(input, 'mateo 12:41{Enter}');
        expect(screen.getByTestId('sermon-passage-result').textContent).toBe('Mateo 12:41');
        await userEvent.click(screen.getByTestId('sermon-passage-save'));
        expect(m.savePassage).toHaveBeenCalledWith('p', ['Mateo 12:41']);
    });

    it('REGRESIÓN (revisión): la propuesta abreviada («Mt 5:17») cuenta como puesta: ayuda, sin botón de más', async () => {
        render(<MemoryRouter><SermonDetailMeta sermon={s({ id: 'p', title: 'La ley: Mt 5:17', bibleReferences: [], content: 'Texto.' })} family={null} /></MemoryRouter>);
        await userEvent.click(screen.getByTestId('sermon-passage-trigger'));
        expect(screen.getByTestId('sermon-passage-result').textContent).toBe('Mateo 5:17');
        expect(screen.getByTestId('sermon-passage-help')).toBeTruthy();
        expect(screen.queryByTestId('sermon-passage-suggestion')).toBeNull();
    });

    it('desde el detalle, varios pasajes como texto', async () => {
        render(<MemoryRouter><SermonDetailMeta sermon={sinPasaje} family={null} /></MemoryRouter>);
        await userEvent.click(screen.getByTestId('sermon-passage-trigger'));
        await userEvent.click(screen.getByTestId('sermon-passage-mode'));
        const campo = screen.getByLabelText('passage.label');
        expect((campo as HTMLInputElement).value).toBe('Jonás 1:1-3');
        await userEvent.type(campo, '; Jonás 2:1');
        await userEvent.click(screen.getByTestId('sermon-passage-save'));
        expect(m.savePassage).toHaveBeenCalledWith('p', ['Jonás 1:1-3', 'Jonás 2:1']);
    });

    it('nunca guarda solo: sin tocar «Guardar» no escribe', async () => {
        render(<MemoryRouter><SermonDetailMeta sermon={sinPasaje} family={null} /></MemoryRouter>);
        await userEvent.click(screen.getByTestId('sermon-passage-trigger'));
        await userEvent.keyboard('{Escape}');
        expect(m.savePassage).not.toHaveBeenCalled();
    });

    it('con pasaje, no hay botón', () => {
        render(<MemoryRouter><SermonDetailMeta sermon={s({ id: 'q' })} family={null} /></MemoryRouter>);
        expect(screen.queryByTestId('sermon-passage-trigger')).toBeNull();
    });
});

describe('6.5: serie y ocasión desde el sermón', () => {
    it('elige la serie desde el detalle; con serie, también se puede sacar', async () => {
        const sermon = s({ id: 'x', seriesId: 'S1' });
        render(<MemoryRouter><SermonDetailMeta sermon={sermon} family={null} userId="u1" seriesTitle="Jonás" /></MemoryRouter>);
        expect(screen.getByTestId('sermon-series-trigger').textContent).toContain('Jonás');
        await userEvent.click(screen.getByTestId('sermon-series-trigger'));
        await userEvent.click(await screen.findByTestId('sermon-series-S2'));
        expect(m.setSeries).toHaveBeenCalledWith('x', 'S2');
        await userEvent.click(screen.getByTestId('sermon-series-trigger'));
        await userEvent.click(await screen.findByTestId('sermon-series-none'));
        expect(m.setSeries).toHaveBeenCalledWith('x', null);
    });

    it('REGRESIÓN (revisión): si ocupa una perícopa, sacarlo de la serie pide confirmación', async () => {
        m.getUserSeries.mockResolvedValue([{ id: 'S1', title: 'Jonás', metadata: { plannedSermons: [{ id: 'p1', week: 1, title: 'T', description: '', passage: 'Jonás 1', draftId: 'x' }] } }]);
        render(<MemoryRouter><SermonDetailMeta sermon={s({ id: 'x', seriesId: 'S1' })} family={null} userId="u1" seriesTitle="Jonás" /></MemoryRouter>);
        await userEvent.click(screen.getByTestId('sermon-series-trigger'));
        await userEvent.click(await screen.findByTestId('sermon-series-none'));
        expect(screen.getByTestId('sermon-series-confirm')).toBeTruthy();
        expect(m.setSeries).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', { name: 'seriesControl.cancel' }));
        expect(m.setSeries).not.toHaveBeenCalled();
        await userEvent.click(await screen.findByTestId('sermon-series-none'));
        await userEvent.click(screen.getByTestId('sermon-series-confirm-go'));
        expect(m.setSeries).toHaveBeenCalledWith('x', null);
    });

    it('sin usuario no se ofrece', () => {
        render(<MemoryRouter><SermonDetailMeta sermon={s({ id: 'x' })} family={null} /></MemoryRouter>);
        expect(screen.queryByTestId('sermon-series-trigger')).toBeNull();
    });

    it('la ocasión de una versión se corrige en la misma versión; vacía la quita', async () => {
        const { SermonVersionBanner } = await import('@/pages/sermons/components/detail/SermonVersionBanner');
        render(<MemoryRouter><SermonVersionBanner sermonId="v2" versionOf="r" versionLabel="Retiro 2025" /></MemoryRouter>);
        await userEvent.click(screen.getByTestId('version-occasion-edit'));
        const input = screen.getByTestId('version-occasion-input');
        expect((input as HTMLInputElement).value).toBe('Retiro 2025');
        await userEvent.clear(input);
        await userEvent.type(input, 'Retiro de jóvenes 2026{Enter}');
        expect(m.setOccasion).toHaveBeenCalledWith('v2', 'Retiro de jóvenes 2026');
        await userEvent.click(screen.getByTestId('version-occasion-edit'));
        await userEvent.clear(screen.getByTestId('version-occasion-input'));
        await userEvent.type(screen.getByTestId('version-occasion-input'), '{Enter}');
        expect(m.setOccasion).toHaveBeenLastCalledWith('v2', null);
    });
});

