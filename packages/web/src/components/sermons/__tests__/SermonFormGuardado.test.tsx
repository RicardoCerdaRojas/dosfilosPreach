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
vi.mock('../SermonSettingsSheet', () => ({
    SermonSettingsSheet: ({ setStatus }: { setStatus: (s: string) => void }) => <button onClick={() => setStatus('published')}>elegir-publicado</button>,
}));
vi.mock('../SermonPreview', () => ({ SermonPreview: () => null }));
// El selector de pasajes de la app trae su módulo de traducción (que arrastra Firebase).
vi.mock('@/i18n', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'es' } }) }));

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
        montar(<SermonForm defaultValues={{ ...guardado, content: '* uno\n* dos' }} onSubmit={vi.fn()} />);
        // El editor cambia las viñetas al cargar: no es una edición del pastor.
        act(() => normalizar!('- uno\n- dos'));
        expect(estado()).toBeNull();
        // Una edición real después sí cuenta.
        fireEvent.change(screen.getByLabelText('contenido'), { target: { value: '- uno\n- dos\n- tres' } });
        expect(estado()).toBe('form.saveState.unsaved');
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

    it('REGRESIÓN (revisión, D3): un borrador viejo con categoría no la revive ni queda «sin guardar» para siempre', async () => {
        const onSubmit = vi.fn().mockResolvedValue(true);
        montar(<SermonForm defaultValues={guardado} restoredValues={{ ...guardado, category: 'adoracion' }} onSubmit={onSubmit} />);
        expect(estado()).toBeNull();
        fireEvent.change(screen.getByLabelText('contenido'), { target: { value: 'Otro.' } });
        await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true })); });
        expect(onSubmit.mock.calls[0]![0].category).toBeNull();
    });

    it('REGRESIÓN: «Guardar y salir» con «Publicado» elegido guarda pero NO sale (la revisión sigue abierta)', async () => {
        const onSubmit = vi.fn().mockResolvedValue(true);
        const onBack = vi.fn();
        montar(<SermonForm defaultValues={guardado} onSubmit={onSubmit} onBack={onBack} />);
        fireEvent.click(screen.getByText('elegir-publicado'));
        fireEvent.click(screen.getByLabelText('actions.back'));
        await act(async () => { fireEvent.click(screen.getByText('leaveDialog.saveAndLeave')); });
        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(onBack).not.toHaveBeenCalled();
    });

    it('REGRESIÓN: «Guardar y salir» con un guardado en curso no manda otro ni sale', async () => {
        const onSubmit = vi.fn();
        const onBack = vi.fn();
        montar(<SermonForm defaultValues={guardado} onSubmit={onSubmit} onBack={onBack} loading />);
        fireEvent.change(screen.getByLabelText('contenido'), { target: { value: 'Texto nuevo.' } });
        fireEvent.click(screen.getByLabelText('actions.back'));
        await act(async () => { fireEvent.click(screen.getByText('leaveDialog.saveAndLeave')); });
        expect(onSubmit).not.toHaveBeenCalled();
        expect(onBack).not.toHaveBeenCalled();
    });

    it('el aviso al salir dice la verdad: sin borrador local, «se pierden»', () => {
        montar(<SermonForm defaultValues={guardado} onSubmit={vi.fn()} onBack={vi.fn()} />);
        fireEvent.change(screen.getByLabelText('contenido'), { target: { value: 'x' } });
        fireEvent.click(screen.getByLabelText('actions.back'));
        expect(screen.getByText('leaveDialog.descriptionNoDraft')).toBeTruthy();
    });
});

describe('SermonForm — el pasaje a la vista (fase 4, pedido del fundador)', () => {
    afterEach(() => cleanup());

    it('REGRESIÓN: el pasaje estaba escondido en el engranaje; ahora está bajo el título, con la propuesta ya puesta (6.1: selector)', async () => {
        const onSubmit = vi.fn().mockResolvedValue(true);
        montar(<SermonForm defaultValues={{ ...guardado, title: 'El Dios que persigue: Jonás 1:1-3' }} onSubmit={onSubmit} />);
        expect(screen.getByTestId('sermon-form-passage')).toBeTruthy();
        fireEvent.click(screen.getByTestId('sermon-passages-add'));
        expect((await screen.findByTestId('sermon-passage-result')).textContent).toBe('Jonás 1:1-3');
        fireEvent.click(screen.getByTestId('sermon-passage-save'));
        // Elegirla es una edición del pastor (nunca se pone sola).
        expect(estado()).toBe('form.saveState.unsaved');
        await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true })); });
        expect(onSubmit.mock.calls[0]![0]).toMatchObject({ bibleReferences: ['Jonás 1:1-3'] });
    });

    it('6.1: lo escrito suelto se guarda normalizado («hebreos 12:1-3» → «Hebreos 12:1-3»); se quita con su botón', async () => {
        const onSubmit = vi.fn().mockResolvedValue(true);
        montar(<SermonForm defaultValues={{ ...guardado, bibleReferences: ['Daniel'] }} onSubmit={onSubmit} />);
        fireEvent.click(screen.getByTestId('sermon-passages-add'));
        fireEvent.change(await screen.findByPlaceholderText('setup.passage.inputPlaceholder'), { target: { value: 'hebreos 12:1-3' } });
        fireEvent.keyDown(screen.getByPlaceholderText('setup.passage.inputPlaceholder'), { key: 'Enter' });
        expect(screen.getByTestId('sermon-passage-result').textContent).toBe('Hebreos 12:1-3');
        fireEvent.click(screen.getByTestId('sermon-passage-save'));
        // La primera ficha es «Daniel», la que ya estaba.
        fireEvent.click(screen.getAllByRole('button', { name: /passage\.remove/ })[0]!);
        await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true })); });
        expect(onSubmit.mock.calls[0]![0]).toMatchObject({ bibleReferences: ['Hebreos 12:1-3'] });
    });

    it('REGRESIÓN (revisión): agregar un pasaje no reescribe los que ya estaban', async () => {
        const onSubmit = vi.fn().mockResolvedValue(true);
        montar(<SermonForm defaultValues={{ ...guardado, bibleReferences: ['Juan 3:16-18; 4:1', 'Jud 3'] }} onSubmit={onSubmit} />);
        fireEvent.click(screen.getByTestId('sermon-passages-add'));
        fireEvent.change(await screen.findByLabelText('passage.label'), { target: { value: 'hebreos 12:1-3' } });
        fireEvent.keyDown(screen.getByLabelText('passage.label'), { key: 'Enter' });
        fireEvent.click(screen.getByTestId('sermon-passage-save'));
        await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true })); });
        expect(onSubmit.mock.calls[0]![0]).toMatchObject({ bibleReferences: ['Juan 3:16-18; 4:1', 'Jud 3', 'Hebreos 12:1-3'] });
    });

    it('como texto: el libro solo y varios a la vez (lo que el selector no cubre)', async () => {
        const onSubmit = vi.fn().mockResolvedValue(true);
        montar(<SermonForm defaultValues={guardado} onSubmit={onSubmit} />);
        fireEvent.click(screen.getByTestId('sermon-passages-add'));
        fireEvent.click(await screen.findByTestId('sermon-passage-mode'));
        fireEvent.change(screen.getByLabelText('passage.label'), { target: { value: 'daniel; Rut 1:1, Juan 3:16, 18' } });
        fireEvent.click(screen.getByTestId('sermon-passage-save'));
        await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true })); });
        expect(onSubmit.mock.calls[0]![0]).toMatchObject({ bibleReferences: ['daniel; Rut 1:1, Juan 3:16, 18'] });
    });

    it('como texto: lo reconocido se normaliza', async () => {
        const onSubmit = vi.fn().mockResolvedValue(true);
        montar(<SermonForm defaultValues={guardado} onSubmit={onSubmit} />);
        fireEvent.click(screen.getByTestId('sermon-passages-add'));
        fireEvent.click(await screen.findByTestId('sermon-passage-mode'));
        fireEvent.change(screen.getByLabelText('passage.label'), { target: { value: 'daniel; rut 1:1' } });
        fireEvent.keyDown(screen.getByLabelText('passage.label'), { key: 'Enter' });
        await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true })); });
        expect(onSubmit.mock.calls[0]![0]).toMatchObject({ bibleReferences: ['Daniel', 'Rut 1:1'] });
    });

    it('con pasaje, no se propone nada', () => {
        montar(<SermonForm defaultValues={{ ...guardado, title: 'Sobre Jonás 1:1-3', bibleReferences: ['Jonás 1:1-3'] }} onSubmit={vi.fn()} />);
        fireEvent.click(screen.getByTestId('sermon-passages-add'));
        expect(screen.queryByTestId('sermon-passage-suggestion')).toBeNull();
        expect(screen.getByTestId('sermon-passage-result').textContent).toBe('');
    });
});
