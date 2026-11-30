import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (k: string, o?: Record<string, string>) => (o?.when ? `${k}:${o.when}` : k), i18n: { language: 'es' } }),
}));
// El editor enriquecido real (MDXEditor) no corre en jsdom: un textarea con el mismo contrato.
let normalizar: ((md: string) => void) | null = null;
vi.mock('@/components/ui/RichSermonEditor', () => ({
    RichSermonEditor: ({ markdown, onChange }: { markdown: string; onChange: (m: string, n?: boolean) => void }) => {
        normalizar = (md) => onChange(md, true);
        return <textarea aria-label="contenido" value={markdown} onChange={(e) => onChange(e.target.value)} />;
    },
}));
vi.mock('../SermonSettingsSheet', () => ({ SermonSettingsSheet: () => null }));
vi.mock('../SermonPreview', () => ({ SermonPreview: () => null }));

import { MemoryRouter } from 'react-router-dom';
import type { ReactElement } from 'react';
import { SermonForm } from '../sermon-form';

const montar = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

const guardado = { title: 'Un título largo', content: 'Texto.', bibleReferences: [], tags: [], status: 'draft' as const };
const estado = () => screen.queryByTestId('sermon-save-state')?.textContent ?? null;

describe('SermonForm — se ve lo que falta guardar (fase 1)', () => {
    afterEach(() => { cleanup(); normalizar = null; });

    it('al abrir no hay nada sin guardar; al escribir, sí', () => {
        montar(<SermonForm defaultValues={guardado} onSubmit={vi.fn()} />);
        expect(estado()).toBeNull();
        fireEvent.change(screen.getByLabelText('contenido'), { target: { value: 'Texto nuevo.' } });
        expect(estado()).toBe('form.saveState.unsaved');
    });

    it('REGRESIÓN: el editor normalizando el texto al cargar NO es una edición', () => {
        montar(<SermonForm defaultValues={guardado} onSubmit={vi.fn()} />);
        act(() => normalizar!('Texto.\n'));
        act(() => normalizar!('Texto. '));
        expect(estado()).toBeNull();
    });

    it('⌘S y Ctrl+S guardan; después ya no dice «sin guardar»', async () => {
        const onSubmit = vi.fn().mockResolvedValue(true);
        montar(<SermonForm defaultValues={guardado} onSubmit={onSubmit} />);
        fireEvent.change(screen.getByLabelText('contenido'), { target: { value: 'Texto nuevo.' } });
        const ev = new KeyboardEvent('keydown', { key: 's', metaKey: true, cancelable: true });
        await act(async () => { window.dispatchEvent(ev); });
        expect(ev.defaultPrevented).toBe(true);
        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(onSubmit.mock.calls[0]![0]).toMatchObject({ content: 'Texto nuevo.' });
        expect(estado()).toBeNull();
        await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'S', ctrlKey: true })); });
        expect(onSubmit).toHaveBeenCalledTimes(2);
    });

    it('si no se guardó (`false`), lo escrito sigue sin guardar', async () => {
        montar(<SermonForm defaultValues={guardado} onSubmit={vi.fn().mockResolvedValue(false)} />);
        fireEvent.change(screen.getByLabelText('contenido'), { target: { value: 'Texto nuevo.' } });
        await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true })); });
        expect(estado()).toBe('form.saveState.unsaved');
    });

    it('mientras guarda, ⌘S no manda otra vez', async () => {
        const onSubmit = vi.fn();
        montar(<SermonForm defaultValues={guardado} onSubmit={onSubmit} loading />);
        await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true })); });
        expect(onSubmit).not.toHaveBeenCalled();
        expect(estado()).toBe('form.saveState.saving');
    });

    it('con fecha de guardado y sin cambios: «Guardado hace…»', () => {
        montar(<SermonForm defaultValues={guardado} onSubmit={vi.fn()} lastSavedAt={new Date(Date.now() - 120_000)} />);
        expect(estado()).toMatch(/^form\.saveState\.saved:/);
    });

    it('un borrador recuperado se muestra y cuenta como sin guardar', () => {
        montar(<SermonForm defaultValues={guardado} restoredValues={{ ...guardado, content: 'Lo que escribí ayer.' }} onSubmit={vi.fn()} />);
        expect((screen.getByLabelText('contenido') as HTMLTextAreaElement).value).toBe('Lo que escribí ayer.');
        expect(estado()).toBe('form.saveState.unsaved');
    });
});
