import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const m = vi.hoisted(() => ({ navigate: vi.fn(), run: vi.fn() }));
vi.mock('react-router-dom', () => ({ useNavigate: () => m.navigate }));
vi.mock('@/hooks/use-sermons', () => ({ useSermonStatusAction: () => ({ run: m.run, loading: false }) }));
vi.mock('@/i18n', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { SermonRowActions } from '../SermonRowActions';

const abrirMenu = async (status: 'draft' | 'published' | 'archived', extra: object = {}) => {
    render(<SermonRowActions sermon={{ id: 's1', title: 'La huida', status }} onDelete={vi.fn()} {...extra} />);
    await userEvent.click(screen.getByTestId('sermon-actions-menu'));
};

beforeEach(() => {
    m.navigate.mockReset();
    m.run.mockReset().mockResolvedValue({});
});

describe('acciones de la lista — el mismo menú que el detalle (fase 2.4)', () => {
    it('REGRESIÓN: un archivado se puede desarchivar desde la lista', async () => {
        await abrirMenu('archived');
        expect(screen.queryByTestId('sermon-menu-publish')).toBeNull();
        await userEvent.click(screen.getByTestId('sermon-menu-unarchive'));
        expect(m.run).toHaveBeenCalledWith('s1', 'unarchive');
    });

    it('publicado: volver a borrador y archivar', async () => {
        await abrirMenu('published');
        expect(screen.getByTestId('sermon-menu-unpublish')).toBeTruthy();
        await userEvent.click(screen.getByTestId('sermon-menu-archive'));
        expect(m.run).toHaveBeenCalledWith('s1', 'archive');
    });

    it('publicar abre el detalle con la acción pedida (las revisiones necesitan el sermón entero)', async () => {
        await abrirMenu('draft');
        await userEvent.click(screen.getByTestId('sermon-menu-publish'));
        expect(m.navigate).toHaveBeenCalledWith('/dashboard/sermons/s1?publicar=1');
        expect(m.run).not.toHaveBeenCalled();
    });

    it('nueva versión y vincular solo si la pantalla los ofrece; el nombre es uno solo (D5)', async () => {
        const version = vi.fn();
        await abrirMenu('draft', { onCreateVersion: version });
        expect(screen.queryByTestId('sermon-menu-linkProject')).toBeNull();
        expect(screen.getByTestId('sermon-menu-newVersion').textContent).toContain('menu.items.newVersion');
        await userEvent.click(screen.getByTestId('sermon-menu-newVersion'));
        expect(version).toHaveBeenCalled();
    });

    it('predicar va a la única ruta de predicación', async () => {
        render(<SermonRowActions sermon={{ id: 's1', title: 'La huida', status: 'draft' }} onDelete={vi.fn()} />);
        await userEvent.click(screen.getByLabelText('actions.preachMode'));
        expect(m.navigate).toHaveBeenCalledWith('/dashboard/sermons/s1/preach');
    });
});
