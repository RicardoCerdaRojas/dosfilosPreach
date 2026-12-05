import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

/**
 * Panel de confesiones (2026-12-05): el catálogo filtra las que tienen
 * secciones sin etiquetar o por revisar, y el detalle aprueba en lote
 * exactamente las secciones que el filtro deja a la vista.
 */
vi.mock('@/i18n', () => ({
    useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k), i18n: { language: 'es' } }),
}));
const params: { confessionId?: string } = {};
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn(), useParams: () => params }));
vi.mock('@/hooks/admin/useAdminAuth', () => ({ useAdminAuth: () => ({ isAdmin: true, loading: false }) }));
vi.mock('@/hooks/admin/useIngestCoreLibrary', () => ({ useIngestCoreLibrary: () => ({ ingest: vi.fn(), isLoading: false }) }));
const etiquetado = { enCurso: false };
vi.mock('@/hooks/admin/useTagDoctrineLevels', () => ({ useTagDoctrineLevels: () => ({ tag: vi.fn(), isLoading: etiquetado.enCurso }) }));
vi.mock('@/hooks/admin/useUpdateSectionDoctrineLevel', () => ({ useUpdateSectionDoctrineLevel: () => ({ update: vi.fn(), isLoading: false }) }));
const approve = vi.fn().mockResolvedValue(true);
vi.mock('@/hooks/admin/useApproveDoctrineLevels', () => ({ useApproveDoctrineLevels: () => ({ approve, isLoading: false }) }));
const confirmar = vi.fn().mockResolvedValue(true);
vi.mock('@/hooks/useConfirm', () => ({ useConfirm: () => ({ confirm: confirmar, confirmDialog: null }) }));

const conf = (id: string, sectionType: 'sectioned' | 'reference' = 'sectioned') => ({
    id, shortTitle: id.toUpperCase(), title: id, tradition: 't', year: 1647, license: 'PD', sectionType,
    ingestStatus: 'complete', sectionCount: 3, rightsStatus: 'PD',
});
const refreshCatalogo = vi.fn();
const sec = (sectionId: string, doctrineLevel?: string, reviewStatus?: string) =>
    ({ sectionId, sectionReference: sectionId, text: `texto ${sectionId}`, doctrineLevel, reviewStatus, order: 0 });
let secciones = [] as ReturnType<typeof sec>[];
vi.mock('@/hooks/admin/useConfessionCatalog', () => ({
    useConfessionCatalog: () => ({
        confessions: [conf('wcf'), conf('heid'), conf('schaff', 'reference')],
        progreso: {
            wcf: { total: 172, etiquetadas: 0, revisadas: 0 },
            heid: { total: 129, etiquetadas: 129, revisadas: 100 },
        },
        loading: false,
        refresh: refreshCatalogo,
    }),
    useConfessionSections: () => ({ sections: secciones, loading: false, refresh: vi.fn() }),
}));

const { ConfessionsAdmin } = await import('../ConfessionsAdmin');

beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    delete params.confessionId;
    etiquetado.enCurso = false;
    secciones = [
        sec('1.1', 'core', 'pending-pastoral-review'),
        sec('1.2', 'distinctive', 'pending-pastoral-review'),
        sec('1.3', 'distinctive', 'reviewed'),
        sec('1.4'),
        sec('1.5', 'core', 'pending-pastoral-review'),
    ];
});

const titulos = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);

describe('catálogo', () => {
    it('«Sin etiquetar» deja solo las que tienen secciones sin nivel', () => {
        render(<ConfessionsAdmin />);
        expect(titulos()).toEqual(['WCF', 'HEID', 'SCHAFF']);
        fireEvent.click(screen.getByRole('button', { name: 'confessions.filter.untagged' }));
        expect(titulos()).toEqual(['WCF']);
        fireEvent.click(screen.getByRole('button', { name: 'confessions.filter.pendingReview' }));
        expect(titulos()).toEqual(['HEID']);
    });

    it('la tarjeta dice cuántas faltan', () => {
        render(<ConfessionsAdmin />);
        expect(screen.getByText('confessions.untaggedCount:{"count":172}')).toBeTruthy();
        expect(screen.getByText('confessions.pendingReviewCount:{"count":29}')).toBeTruthy();
    });
});

describe('detalle', () => {
    it('con «Centrales» aprueba solo las centrales pendientes, y vuelve a contar el catálogo', async () => {
        params.confessionId = 'wcf';
        render(<ConfessionsAdmin />);
        fireEvent.click(screen.getByRole('button', { name: /^confessions\.sectionFilter\.core/ }));
        expect(screen.queryByText('texto 1.2')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: /confessions\.approveVisible:\{"count":2\}/ }));
        await waitFor(() => expect(approve).toHaveBeenCalledWith({
            confessionId: 'wcf',
            sections: [{ sectionId: '1.1', doctrineLevel: 'core' }, { sectionId: '1.5', doctrineLevel: 'core' }],
        }));
        expect(confirmar).toHaveBeenCalledWith({ body: expect.stringContaining('"count":2') });
        expect(confirmar.mock.calls[0]![0].body).not.toContain('approveIncludesDistinctive');
        await waitFor(() => expect(refreshCatalogo).toHaveBeenCalled());
    });

    it('«Distintivas» no incluye la ya revisada; si cancela, no se aprueba nada', async () => {
        params.confessionId = 'wcf';
        confirmar.mockResolvedValueOnce(false);
        render(<ConfessionsAdmin />);
        fireEvent.click(screen.getByRole('button', { name: /^confessions\.sectionFilter\.distinctive/ }));
        fireEvent.click(screen.getByRole('button', { name: /confessions\.approveVisible:\{"count":1\}/ }));
        await waitFor(() => expect(confirmar).toHaveBeenCalled());
        expect(approve).not.toHaveBeenCalled();
    });

    it('con «Por revisar» el aviso dice cuántas distintivas incluye', async () => {
        params.confessionId = 'wcf';
        render(<ConfessionsAdmin />);
        fireEvent.click(screen.getByRole('button', { name: /^confessions\.sectionFilter\.pending/ }));
        fireEvent.click(screen.getByRole('button', { name: /confessions\.approveVisible:\{"count":3\}/ }));
        await waitFor(() => expect(confirmar).toHaveBeenCalled());
        expect(confirmar.mock.calls[0]![0].body).toContain('confessions.approveIncludesDistinctive:{"count":1}');
        await waitFor(() => expect(approve).toHaveBeenCalledWith({
            confessionId: 'wcf',
            sections: [
                { sectionId: '1.1', doctrineLevel: 'core' },
                { sectionId: '1.2', doctrineLevel: 'distinctive' },
                { sectionId: '1.5', doctrineLevel: 'core' },
            ],
        }));
    });

    it('mientras se etiqueta no se puede aprobar', () => {
        params.confessionId = 'wcf';
        etiquetado.enCurso = true;
        render(<ConfessionsAdmin />);
        const boton = screen.getByRole('button', { name: /confessions\.approveVisible/ }) as HTMLButtonElement;
        expect(boton.disabled).toBe(true);
    });

    it('sin nada aprobable a la vista, no hay botón', () => {
        params.confessionId = 'wcf';
        render(<ConfessionsAdmin />);
        fireEvent.click(screen.getByRole('button', { name: /^confessions\.sectionFilter\.untagged/ }));
        expect(screen.getByText('texto 1.4')).toBeTruthy();
        expect(screen.queryByRole('button', { name: /approveVisible/ })).toBeNull();
    });
});
