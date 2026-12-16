import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { BiblePassageViewer } from '../BiblePassageViewer';

/**
 * El visor de un pasaje atribuye la versión que de verdad mostró: la RVR1960
 * con su línea de derechos, la ASV sin ella, y nada si el texto no se encontró.
 */

afterEach(() => {
    cleanup();
    vi.useRealTimers();
});

async function abrir(reference: string) {
    vi.useFakeTimers();
    render(<BiblePassageViewer reference={reference} onClose={() => undefined} />);
    await act(async () => {
        vi.advanceTimersByTime(250);
    });
}

describe('visor de un pasaje', () => {
    it('un pasaje en español: fuente RVR1960 y línea de derechos', async () => {
        await abrir('Juan 3:16');
        expect(screen.getByText(/Fuente: Reina Valera 1960/)).toBeInTheDocument();
        expect(screen.getByTestId('rvr1960-copyright')).toBeInTheDocument();
    });

    it('un pasaje en inglés: fuente ASV, sin la línea de la RVR1960', async () => {
        await abrir('John 3:16');
        expect(screen.getByText(/Fuente: American Standard Version/)).toBeInTheDocument();
        expect(screen.queryByTestId('rvr1960-copyright')).toBeNull();
    });

    it('un pasaje que no se encontró no atribuye ninguna versión', async () => {
        await abrir('Libro Inventado 9:99');
        expect(screen.getByText(/No se pudo encontrar el texto/)).toBeInTheDocument();
        expect(screen.queryByText(/Fuente:/)).toBeNull();
        expect(screen.queryByTestId('rvr1960-copyright')).toBeNull();
    });
});
