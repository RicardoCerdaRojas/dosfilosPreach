import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SermonEntity } from '@dosfilos/domain';

const t = (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k);
vi.mock('@/i18n', () => ({ useTranslation: () => ({ t, i18n: { language: 'es' } }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t, i18n: { language: 'es' } }) }));
vi.mock('@/hooks/use-sermons', () => ({ useSermonStatusAction: () => ({ run: vi.fn(), loading: false }) }));

import { SermonCard } from '../SermonCard';

const HOY = new Date(2026, 10, 30, 10);
const sermon = (o: Record<string, unknown> = {}) =>
    SermonEntity.createSummary({
        id: 's1',
        userId: 'u1',
        title: 'El Dios que persigue al rebelde',
        bibleReferences: ['Jonás 1:1-3'],
        tags: ['gracia'],
        status: 'draft',
        updatedAt: new Date(2026, 10, 27),
        ...o,
    } as never);

const pintar = (s: SermonEntity, extra: Partial<React.ComponentProps<typeof SermonCard>> = {}) =>
    render(
        <MemoryRouter initialEntries={['/lista']}>
            <Routes>
                <Route path="/lista" element={<SermonCard sermon={s} versions={[]} seriesName={null} project={null} now={HOY} handlers={{ onDelete: vi.fn() }} {...extra} />} />
                <Route path="/dashboard/sermons/:id" element={<p>detalle abierto</p>} />
            </Routes>
        </MemoryRouter>,
    );

beforeEach(() => {
    vi.clearAllMocks();
});

describe('tarjeta del sermón (fase 3.2)', () => {
    it('el pasaje va ANTES que el título, y el título es un enlace real al detalle', () => {
        pintar(sermon());
        const card = screen.getByTestId('sermon-card-s1');
        const texto = card.textContent ?? '';
        expect(texto.indexOf('Jonás 1:1-3')).toBeGreaterThanOrEqual(0);
        expect(texto.indexOf('Jonás 1:1-3')).toBeLessThan(texto.indexOf('El Dios que persigue'));
        const link = screen.getByRole('link', { name: 'El Dios que persigue al rebelde' });
        expect(link.getAttribute('href')).toBe('/dashboard/sermons/s1');
    });

    it('con teclado: Enter sobre el título abre el sermón', async () => {
        pintar(sermon());
        screen.getByRole('link', { name: 'El Dios que persigue al rebelde' }).focus();
        await userEvent.keyboard('{Enter}');
        expect(screen.getByText('detalle abierto')).toBeTruthy();
    });

    it('dice qué le falta (un borrador sin fecha)', () => {
        pintar(sermon());
        expect(screen.getByTestId('sermon-gaps').textContent).toContain('gaps.noDate');
    });

    it('con fecha: la muestra y deja de pedirla; «editado» si nunca se predicó', () => {
        pintar(sermon({ scheduledDate: new Date(Date.UTC(2026, 11, 6)) }));
        expect(screen.getByTestId('sermon-card-date').textContent).toMatch(/6/);
        expect(screen.queryByTestId('sermon-gaps')).toBeNull();
        expect(screen.getByTestId('sermon-card-s1').textContent).toContain('list.editedAgo');
    });

    it('«predicado el …» cuando hay predicación registrada', () => {
        pintar(sermon({ status: 'published', timesPreached: 1, lastPreachedAt: new Date(2026, 10, 29, 11) }));
        expect(screen.getByTestId('sermon-card-s1').textContent).toContain('list.preachedOn');
    });

    it('en modo selección, tocar la tarjeta MARCA en vez de abrir', async () => {
        const onToggle = vi.fn();
        pintar(sermon(), { selection: { selected: false, active: true, onToggle } });
        await userEvent.click(screen.getByRole('link', { name: 'El Dios que persigue al rebelde' }));
        expect(onToggle).toHaveBeenCalledWith('s1');
        expect(screen.queryByText('detalle abierto')).toBeNull();
    });

    it('la casilla tiene nombre con el título del sermón', async () => {
        const onToggle = vi.fn();
        pintar(sermon(), { selection: { selected: false, active: false, onToggle } });
        await userEvent.click(screen.getByRole('checkbox', { name: /list\.select.*El Dios que persigue/ }));
        expect(onToggle).toHaveBeenCalledWith('s1');
    });

    it('las versiones van en su chip (sin carrusel)', async () => {
        const v = sermon({ id: 'v2', versionOf: 's1', status: 'archived', versionLabel: 'Texto del estudio antes de unificar' });
        pintar(sermon(), { versions: [v] });
        await userEvent.click(screen.getByTestId('sermon-versions-trigger'));
        const lista = screen.getByTestId('sermon-versions-list');
        expect(within(lista).getByText('Texto del estudio antes de unificar')).toBeTruthy();
        expect(within(lista).getByText('versions.original')).toBeTruthy();
    });
});
