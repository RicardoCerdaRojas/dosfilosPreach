import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

/**
 * La línea de derechos de la RVR1960 que la plataforma pone debajo del texto
 * bíblico que muestra: sin «Utilizado con permiso» (falta el permiso escrito
 * para uso comercial) y nunca debajo de un texto en inglés (ASV).
 */

// Con el servicio REAL: la detección de lengua es la misma que decide qué
// Biblia devuelve el texto.
import { Rvr1960CopyrightLine } from '../Rvr1960CopyrightLine';

afterEach(() => cleanup());

describe('línea de derechos de la RVR1960', () => {
    it('debajo de un texto en español: la línea, sin «con permiso»', () => {
        render(<Rvr1960CopyrightLine references={['Juan 3:16']} />);
        const linea = screen.getByTestId('rvr1960-copyright');
        expect(linea.textContent).toMatch(/^Texto bíblico: Reina-Valera 1960™ © Sociedades Bíblicas en América Latina, 1960\./);
        expect(linea.textContent).not.toMatch(/permiso/i);
    });

    it('una sola línea aunque haya varias referencias, y basta una en español', () => {
        render(<Rvr1960CopyrightLine references={['John 3:16', 'Juan 1:1', 'Salmo 23']} />);
        expect(screen.getAllByTestId('rvr1960-copyright')).toHaveLength(1);
    });

    it('nada debajo de un texto en inglés, ni sin referencias', () => {
        const { container } = render(<Rvr1960CopyrightLine references={['John 3:16', 'Romans 8:28']} />);
        expect(container.firstChild).toBeNull();
        cleanup();
        const vacio = render(<Rvr1960CopyrightLine references={['', '  ']} />);
        expect(vacio.container.firstChild).toBeNull();
    });

    it('la lengua con que se pidió el texto manda sobre el libro', () => {
        const { container } = render(<Rvr1960CopyrightLine references={['Juan 3:16']} locale="en" />);
        expect(container.firstChild).toBeNull();
        cleanup();
        render(<Rvr1960CopyrightLine references={['John 3:16']} locale="es-MX" />);
        expect(screen.getByTestId('rvr1960-copyright')).toBeInTheDocument();
    });
});
