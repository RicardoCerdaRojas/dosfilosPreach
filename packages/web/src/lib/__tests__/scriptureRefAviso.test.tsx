import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

/**
 * La ventana de una cita bíblica dice la versión que de verdad muestra: la
 * RVR1960 lleva su etiqueta y su línea de derechos (sin «Utilizado con
 * permiso»: la plataforma no tiene todavía el permiso escrito); un libro en
 * inglés se lee en la ASV y no se atribuye a la RVR1960.
 */

vi.mock('@/services/LocalBibleService', () => ({
    LocalBibleService: {
        getVerses: (ref: string) => `Texto de ${ref}`,
        getVersionName: (ref: string) =>
            /john/i.test(ref) ? 'American Standard Version' : 'Reina Valera 1960',
    },
}));

import { ScriptureRef } from '../citations';

afterEach(() => cleanup());

function abrir(referencia: string) {
    render(<ScriptureRef data-scripture={encodeURIComponent(referencia)}>{referencia}</ScriptureRef>);
    fireEvent.click(screen.getByRole('button'));
}

describe('ventana de una cita bíblica', () => {
    it('una cita en español muestra la RVR1960 con su línea de derechos, sin «con permiso»', () => {
        abrir('Juan 3:16');
        expect(screen.getByText('RVR 1960')).toBeInTheDocument();
        const linea = screen.getByText(/Reina-Valera 1960™ © Sociedades Bíblicas en América Latina/);
        expect(linea.textContent).not.toMatch(/permiso/i);
    });

    it('una cita en inglés se rotula ASV y no lleva la línea de la RVR1960', () => {
        abrir('John 3:16');
        expect(screen.getByText('ASV')).toBeInTheDocument();
        expect(screen.queryByText(/Reina-Valera 1960™/)).not.toBeInTheDocument();
    });
});
