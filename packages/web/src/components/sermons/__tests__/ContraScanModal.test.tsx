import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import type { DissentingChunk } from '@dosfilos/domain';
import { ContraScanModal } from '../ContraScanModal';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const fragmento: DissentingChunk = {
    chunkId: 'c1',
    resourceId: 'r1',
    resourceTitle: 'Predicación con propósito',
    resourceAuthor: 'Jay E. Adams',
    excerpt: 'Extracto.',
    tension: 'Adams sostiene X.',
    score: 0.8,
    fromPersonalLibrary: true,
} as DissentingChunk;

function abrir(chunks: DissentingChunk[], publishing = false) {
    const onOpenChange = vi.fn();
    render(
        <ContraScanModal
            open
            onOpenChange={onOpenChange}
            centralIdea="Mi idea."
            dissentingChunks={chunks}
            publishing={publishing}
            onProceed={vi.fn()}
            onConsider={vi.fn()}
            onOverride={vi.fn()}
        />,
    );
    return onOpenChange;
}

/**
 * Un clic afuera, como lo escucha Radix: `pointerdown` sobre el documento. Radix
 * registra ese oyente un tick DESPUÉS de montar, así que hay que esperarlo.
 */
const clicAfuera = async () => {
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    fireEvent.pointerDown(document.body);
};

describe('ContraScanModal — se cierra solo con sus botones', () => {
    afterEach(cleanup);

    it.each([
        ['sin posturas contrarias', [] as DissentingChunk[]],
        ['con posturas contrarias', [fragmento]],
    ])('REGRESIÓN: un clic afuera no la cierra (%s; fundador, 2026-11-29)', async (_n, chunks) => {
        const onOpenChange = abrir(chunks);
        await clicAfuera();
        fireEvent.focusIn(document.body);
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it('«Cancelar» sí la cierra', () => {
        const onOpenChange = abrir([]);
        fireEvent.click(screen.getByText('contraScan.cancel'));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('la ✕ no se ofrece mientras publica (revisión adversarial)', () => {
        abrir([fragmento]);
        expect(screen.queryByRole('button', { name: /close/i })).not.toBeNull();
        cleanup();
        abrir([fragmento], true);
        expect(screen.queryByRole('button', { name: /close/i })).toBeNull();
    });

    it('Escape la cierra, salvo mientras publica', () => {
        const onOpenChange = abrir([fragmento]);
        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
        expect(onOpenChange).toHaveBeenCalledWith(false);
        cleanup();

        const mientras = abrir([fragmento], true);
        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
        expect(mientras).not.toHaveBeenCalled();
    });
});
