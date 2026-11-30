import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const m = vi.hoisted(() => ({ getUserSeries: vi.fn(), link: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock('@dosfilos/application', () => ({ seriesService: { getUserSeries: m.getUserSeries, linkSermonToPericope: m.link } }));
vi.mock('sonner', () => ({ toast: { success: m.success, error: m.error } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }) }));
// El Select de Radix no corre en jsdom: uno nativo con la misma API.
vi.mock('@/components/ui/select', () => ({
    Select: ({ value, onValueChange, children }: any) => (
        <select data-testid="serie" value={value} onChange={(e) => onValueChange(e.target.value)}><option value="" />{children}</select>
    ),
    SelectTrigger: ({ children }: any) => <>{children}</>,
    SelectValue: () => null,
    SelectContent: ({ children }: any) => <>{children}</>,
    SelectItem: ({ value, children }: any) => <option value={value}>{children}</option>,
}));

import { SermonPlanLinkDialog } from '../SermonPlanLinkDialog';

const serie = {
    id: 'S', title: 'Jonás',
    metadata: { plannedSermons: [
        { id: 'p1', week: 1, title: 'T1', description: '', passage: 'Jonás 1:1-3', draftId: 'otro' },
        { id: 'p2', week: 2, title: 'T2', description: '', passage: 'Jonás 1:4-16' },
    ] },
};

beforeEach(() => {
    Object.values(m).forEach((f) => f.mockReset());
    m.getUserSeries.mockResolvedValue([serie, { id: 'sinPlan', title: 'Sin plan', metadata: {} }]);
    m.link.mockResolvedValue({ replaced: null });
});

async function abrir(sermonId: string | null, onDone = vi.fn()) {
    render(<SermonPlanLinkDialog open onOpenChange={vi.fn()} userId="u1" sermonId={sermonId} onDone={onDone} />);
    await waitFor(() => expect(screen.getByTestId('serie')).toBeTruthy());
    await userEvent.selectOptions(screen.getByTestId('serie'), 'S');
    return onDone;
}

describe('SermonPlanLinkDialog (D6, fase 2.7)', () => {
    it('solo ofrece series con plan', async () => {
        await abrir('s1');
        expect(screen.queryByText('Sin plan')).toBeNull();
    });

    it('perícopa libre: asocia el sermón', async () => {
        const done = await abrir('s1');
        await userEvent.click(screen.getByTestId('plan-link-pericope-p2'));
        expect(screen.queryByTestId('plan-link-replace-note')).toBeNull();
        await userEvent.click(screen.getByTestId('plan-link-confirm'));
        expect(m.link).toHaveBeenCalledWith('S', 'p2', 's1');
        expect(done).toHaveBeenCalledWith(expect.objectContaining({ seriesId: 'S', plannedSermonId: 'p2' }));
    });

    it('REGRESIÓN: una perícopa ocupada avisa que reemplaza antes de asociar', async () => {
        await abrir('s1');
        await userEvent.click(screen.getByTestId('plan-link-pericope-p1'));
        expect(screen.getByTestId('plan-link-replace-note')).toBeTruthy();
        expect(screen.getByTestId('plan-link-confirm').textContent).toContain('planLink.replace');
    });

    it('sin sermón todavía (al crear): solo elige, no asocia', async () => {
        const done = await abrir(null);
        await userEvent.click(screen.getByTestId('plan-link-pericope-p2'));
        await userEvent.click(screen.getByTestId('plan-link-confirm'));
        expect(m.link).not.toHaveBeenCalled();
        expect(done).toHaveBeenCalledWith(expect.objectContaining({ plannedSermonId: 'p2' }));
    });
});
