import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SermonEntity } from '@dosfilos/domain';

const t = (k: string, o?: Record<string, unknown>) => (o && 'count' in o ? `${k}:${o.count}` : k);
vi.mock('@/i18n', () => ({ useTranslation: () => ({ t, i18n: { language: 'es' } }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t, i18n: { language: 'es' } }) }));

const m = vi.hoisted(() => ({
    lista: { sermons: [] as unknown[], loading: false, error: null as string | null, refetch: vi.fn() },
    seeds: new Map<string, unknown>(),
    estado: vi.fn(),
    etiqueta: vi.fn(),
    serie: vi.fn(),
    series: [{ id: 'S1', title: 'Jonás' }] as unknown[],
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: m.toast }));
vi.mock('@/hooks/use-sermons', () => ({
    useSermons: () => m.lista,
    useDeleteSermon: () => ({ deleteSermon: vi.fn(), loading: false }),
    useSermonStatusAction: () => ({ run: vi.fn(), loading: false }),
    useSermonSchedule: () => ({ save: vi.fn(), saving: false }),
    useInvalidateSermonList: () => vi.fn(),
}));
vi.mock('@/hooks/usePastoralSeedsByUser', () => ({
    usePastoralSeedsByUser: () => ({ bySermonId: m.seeds, seeds: [...m.seeds.values()], loading: false, refetch: vi.fn() }),
}));
vi.mock('@/hooks/faculty/useFacultyProjects', () => ({ useFacultyProjects: () => ({ projects: [] }) }));
vi.mock('@/hooks/usePastoralFidelityGate', () => ({ usePastoralFidelityGate: () => ({ allowed: false }) }));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'u1' } }) }));
vi.mock('@dosfilos/application', () => ({
    seriesService: { getUserSeries: vi.fn(async () => m.series), assignSermonToSeries: m.serie },
    sermonService: { changeSermonStatus: m.estado, addTagToSermon: m.etiqueta },
}));
vi.mock('@/components/sermons/SermonPlanLinkDialog', () => ({ SermonPlanLinkDialog: () => null }));
// La barra única se monta por portal en el layout; aquí se dibuja en el lugar.
vi.mock('@/components/layout/barra-de-pagina', () => ({
    BarraDePagina: (p: { titulo: string; dato?: React.ReactNode; controles?: React.ReactNode; acciones?: React.ReactNode }) => (
        <header data-testid="barra">
            <h1>{p.titulo}</h1>
            <span data-testid="barra-dato">{p.dato}</span>
            {p.controles}
            {p.acciones}
        </header>
    ),
}));

import { SermonsPage } from '../../sermons';

const s = (o: Record<string, unknown>) =>
    SermonEntity.createSummary({ userId: 'u1', title: 'Un sermón de prueba', bibleReferences: [], tags: [], status: 'published', updatedAt: new Date(2026, 9, 1), ...o } as never);

const pintar = () => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><SermonsPage /></MemoryRouter></QueryClientProvider>);

beforeEach(() => {
    m.lista = { sermons: [], loading: false, error: null, refetch: vi.fn() };
    m.seeds = new Map();
    m.series = [{ id: 'S1', title: 'Jonás' }];
    try { window.localStorage.clear(); } catch { /* */ }
});

describe('lista de sermones (fase 3)', () => {
    it('cargando: esqueletos con forma de tarjeta, no un círculo girando', () => {
        m.lista = { ...m.lista, loading: true };
        pintar();
        expect(screen.getByTestId('sermons-skeleton')).toBeTruthy();
    });

    it('REGRESIÓN: si la lista falla hay un error con «Reintentar» (antes no había estado de error)', async () => {
        m.lista = { ...m.lista, sermons: [s({ id: 'a' })], error: 'boom' };
        pintar();
        await userEvent.click(within(screen.getByTestId('sermons-error')).getByRole('button', { name: 'list.retry' }));
        expect(m.lista.refetch).toHaveBeenCalled();
    });

    it('busca por pasaje sin acentos y «Limpiar filtros» vuelve a mostrar todo', async () => {
        m.lista = { ...m.lista, sermons: [s({ id: 'a', title: 'El Dios que persigue', bibleReferences: ['Jonás 1:1-3'] }), s({ id: 'b', title: 'La paz que sobrepasa', bibleReferences: ['Filipenses 4:7'] })] };
        pintar();
        await userEvent.type(screen.getByTestId('sermons-search'), 'jonas');
        expect(screen.getByTestId('sermon-card-a')).toBeTruthy();
        expect(screen.queryByTestId('sermon-card-b')).toBeNull();
        await userEvent.clear(screen.getByTestId('sermons-search'));
        await userEvent.type(screen.getByTestId('sermons-search'), 'romanos');
        await userEvent.click(screen.getByTestId('sermons-clear-filters'));
        expect(screen.getByTestId('sermon-card-a')).toBeTruthy();
        expect(screen.getByTestId('sermon-card-b')).toBeTruthy();
    });

    it('«Esta semana» arriba con lo que tiene fecha en los próximos siete días', () => {
        const pronto = new Date();
        pronto.setDate(pronto.getDate() + 2);
        const lejos = new Date();
        lejos.setDate(lejos.getDate() + 30);
        m.lista = { ...m.lista, sermons: [s({ id: 'a', scheduledDate: pronto }), s({ id: 'b', scheduledDate: lejos })] };
        pintar();
        const semana = screen.getByTestId('sermons-this-week');
        expect(within(semana).getByTestId('sermon-card-a')).toBeTruthy();
        expect(within(semana).queryByTestId('sermon-card-b')).toBeNull();
    });

    it('sin nada esta semana, no hay bloque', () => {
        m.lista = { ...m.lista, sermons: [s({ id: 'a' })] };
        pintar();
        expect(screen.queryByTestId('sermons-this-week')).toBeNull();
    });

    it('D3: ya no existe «Estudios terminados»; un estudio con texto está en Sermones', async () => {
        m.seeds = new Map([
            ['curso', { sermonId: 'curso', passage: 'Rut 1', completedSteps: 2, totalSteps: 8, completed: false, updatedAt: new Date() }],
            ['hecho', { sermonId: 'hecho', passage: 'Rut 2', completedSteps: 8, totalSteps: 8, completed: true, updatedAt: new Date() }],
        ]);
        m.lista = {
            ...m.lista,
            sermons: [
                s({ id: 'curso', status: 'draft', hasContent: false, wizardProgress: { currentStep: 2, passage: 'Rut 1' } }),
                s({ id: 'hecho', status: 'draft', hasContent: true, wizardProgress: { currentStep: 8, passage: 'Rut 2' } }),
            ],
        };
        pintar();
        expect(screen.queryByText(/finished/i)).toBeNull();
        expect(screen.getByTestId('sermon-card-hecho')).toBeTruthy();
        expect(screen.queryByTestId('sermon-card-curso')).toBeNull();
        await userEvent.click(screen.getByTestId('sermons-tab-studies'));
        expect(screen.getByText('Un sermón de prueba')).toBeTruthy();
        expect(screen.queryByTestId('sermon-card-hecho')).toBeNull();
    });

    it('vista de lista: selección múltiple con casilla visible', async () => {
        m.lista = { ...m.lista, sermons: [s({ id: 'a' }), s({ id: 'b', title: 'Otro sermón de prueba' })] };
        pintar();
        await userEvent.click(screen.getByRole('button', { name: 'list.viewTable' }));
        await userEvent.click(screen.getByTestId('sermon-row-checkbox-a'));
        expect(screen.getByTestId('sermons-bulk-selection-bar')).toBeTruthy();
    });

    it('la vista elegida se recuerda al volver', async () => {
        m.lista = { ...m.lista, sermons: [s({ id: 'a' })] };
        const { unmount } = pintar();
        await userEvent.click(screen.getByRole('button', { name: 'list.viewTable' }));
        unmount();
        pintar();
        expect(screen.getByTestId('sermon-row-a')).toBeTruthy();
    });

    it('sin almacenamiento (ventana privada) la lista se dibuja igual', () => {
        const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('SecurityError'); });
        m.lista = { ...m.lista, sermons: [s({ id: 'a' })] };
        pintar();
        expect(screen.getByTestId('sermon-card-a')).toBeTruthy();
        get.mockRestore();
    });

    it('el título y la cuenta van en la barra única', () => {
        m.lista = { ...m.lista, sermons: [s({ id: 'a' }), s({ id: 'b', status: 'working' })] };
        pintar();
        expect(screen.getByTestId('barra-dato').textContent).toBe('list.count:1');
    });
});

describe('6.3: de a 30', () => {
    const muchos = () => Array.from({ length: 35 }, (_, i) => s({ id: `s${i}`, title: `Sermón número ${i + 1}`, updatedAt: new Date(2026, 9, 1, 0, i) }));

    it('dibuja 30 y «Mostrar más» trae el resto', async () => {
        m.lista = { ...m.lista, sermons: muchos() };
        pintar();
        expect(document.querySelectorAll('[data-testid^="sermon-card-s"]').length).toBe(30);
        await userEvent.click(screen.getByTestId('sermons-show-more'));
        expect(document.querySelectorAll('[data-testid^="sermon-card-s"]').length).toBe(35);
        expect(screen.queryByTestId('sermons-show-more')).toBeNull();
    });

    it('REGRESIÓN: «Seleccionar todos» marca solo lo que se ve (no borra en lote lo no mostrado)', async () => {
        m.lista = { ...m.lista, sermons: muchos() };
        pintar();
        await userEvent.click(screen.getByRole('button', { name: 'list.viewTable' }));
        await userEvent.click(screen.getByTestId('sermon-row-checkbox-s34'));
        await userEvent.click(screen.getByRole('checkbox', { name: 'list.selectAll' }));
        expect(screen.getByTestId('sermons-bulk-selection-bar').textContent).toContain('list.selectedOf:30');
    });
});

describe('6.4: en lote', () => {
    const tres = () => [s({ id: 'a' }), s({ id: 'b', status: 'archived', title: 'Ya archivado de antes' }), s({ id: 'c', status: 'draft', hasContent: true, title: 'Un borrador con texto' })];

    it('archivar salta los ya archivados; etiquetar y asignar serie van a cada uno', async () => {
        m.lista = { ...m.lista, sermons: tres() };
        m.estado.mockReset().mockResolvedValue({});
        m.etiqueta.mockReset().mockResolvedValue(undefined);
        m.serie.mockReset().mockResolvedValue(undefined);
        pintar();
        await userEvent.click(screen.getByRole('button', { name: 'list.viewTable' }));
        for (const id of ['a', 'b', 'c']) await userEvent.click(screen.getByTestId(`sermon-row-checkbox-${id}`));
        await userEvent.click(screen.getByTestId('bulk-archive'));
        expect(m.estado.mock.calls.map((c) => c[0]).sort()).toEqual(['a', 'c']);
        for (const id of ['a', 'c']) await userEvent.click(screen.getByTestId(`sermon-row-checkbox-${id}`));
        await userEvent.click(screen.getByTestId('bulk-tag'));
        await userEvent.type(screen.getByTestId('bulk-tag-input'), 'Navidad');
        await userEvent.click(screen.getByTestId('bulk-tag-apply'));
        expect(m.etiqueta.mock.calls).toEqual([['a', 'Navidad'], ['c', 'Navidad']].sort());
        for (const id of ['a']) await userEvent.click(screen.getByTestId(`sermon-row-checkbox-${id}`));
        await userEvent.click(screen.getByTestId('bulk-series'));
        await userEvent.click(await screen.findByTestId('bulk-series-S1'));
        expect(m.serie).toHaveBeenCalledWith('S1', 'a');
    });

    it('REGRESIÓN (revisión): cambiar la serie de uno que ocupa una perícopa pide confirmación antes', async () => {
        m.series = [{ id: 'S0', title: 'Rut', metadata: { plannedSermons: [{ id: 'p1', week: 1, title: 'T', description: '', passage: 'Rut 1', draftId: 'a' }] } }, { id: 'S1', title: 'Jonás' }];
        m.lista = { ...m.lista, sermons: [s({ id: 'a', seriesId: 'S0' }), s({ id: 'b', title: 'Otro sermón cualquiera' })] };
        m.serie.mockReset().mockResolvedValue(undefined);
        pintar();
        await userEvent.click(screen.getByRole('button', { name: 'list.viewTable' }));
        for (const id of ['a', 'b']) await userEvent.click(screen.getByTestId(`sermon-row-checkbox-${id}`));
        await userEvent.click(screen.getByTestId('bulk-series'));
        await userEvent.click(await screen.findByTestId('bulk-series-S1'));
        expect(screen.getByTestId('bulk-series-confirm').textContent).toContain('bulk.detachWarning:1');
        expect(m.serie).not.toHaveBeenCalled();
        await userEvent.click(screen.getByTestId('bulk-series-confirm-go'));
        expect(m.serie.mock.calls.map((c) => c[1]).sort()).toEqual(['a', 'b']);
    });

    it('si no había nada que cambiar, lo dice', async () => {
        m.lista = { ...m.lista, sermons: tres() };
        m.estado.mockReset();
        m.toast.info.mockReset();
        pintar();
        await userEvent.click(screen.getByRole('button', { name: 'list.viewTable' }));
        await userEvent.click(screen.getByTestId('sermon-row-checkbox-b'));
        await userEvent.click(screen.getByTestId('bulk-archive'));
        expect(m.estado).not.toHaveBeenCalled();
        expect(m.toast.info).toHaveBeenCalledWith('bulk.nothing');
    });

    it('REGRESIÓN (revisión): al cambiar un filtro se suelta la selección', async () => {
        m.lista = { ...m.lista, sermons: tres() };
        pintar();
        await userEvent.click(screen.getByRole('button', { name: 'list.viewTable' }));
        await userEvent.click(screen.getByTestId('sermon-row-checkbox-a'));
        expect(screen.getByTestId('sermons-bulk-selection-bar')).toBeTruthy();
        await userEvent.type(screen.getByTestId('sermons-search'), 'borrador');
        await userEvent.clear(screen.getByTestId('sermons-search'));
        expect(screen.queryByTestId('sermons-bulk-selection-bar')).toBeNull();
    });
});
