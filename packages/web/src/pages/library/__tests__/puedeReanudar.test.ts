import { describe, it, expect } from 'vitest';
import { puedeReanudar } from '../puedeReanudar';
import { resolveResourceStatusPill } from '../resourceStatusPill';

type Recurso = Parameters<typeof puedeReanudar>[0];
const avance = { paginasHechas: 746, totalPaginas: 792, porcentaje: 94, ultimoRango: '735-746', rangosEstimados: 66 };
const cortada = (parcial: Partial<Recurso> = {}): Recurso => ({
    textExtractionStatus: 'failed',
    extractionFailureReason: 'sin-saldo',
    extractionProgress: avance,
    ...parcial,
} as Recurso);

describe('puedeReanudar', () => {
    it('ofrece reanudar una cadena cortada por saldo, por intentos agotados o por caída', () => {
        expect(puedeReanudar(cortada())).toBe(true);
        expect(puedeReanudar(cortada({ extractionFailureReason: 'error' }))).toBe(true);
        expect(puedeReanudar(cortada({ extractionFailureReason: 'stalled' }))).toBe(true);
    });

    it('no la ofrece si no hubo cadena: la pasada única no deja avance', () => {
        expect(puedeReanudar(cortada({ extractionProgress: undefined }))).toBe(false);
    });

    it('no la ofrece para fallos que no dejan nada que continuar', () => {
        expect(puedeReanudar(cortada({ extractionFailureReason: 'timeout' }))).toBe(false);
        expect(puedeReanudar(cortada({ extractionFailureReason: 'funcion-pausada' }))).toBe(false);
        expect(puedeReanudar(cortada({ extractionFailureReason: undefined }))).toBe(false);
    });

    it('no la ofrece en un libro en curso, listo o del sistema', () => {
        expect(puedeReanudar(cortada({ textExtractionStatus: 'processing' }))).toBe(false);
        expect(puedeReanudar(cortada({ textExtractionStatus: 'ready' }))).toBe(false);
        expect(puedeReanudar(cortada({ isSystemSource: true }))).toBe(false);
    });
});

describe('la píldora de un libro sin saldo', () => {
    it('dice «en pausa», no «error»: el problema no es del libro', () => {
        const pausa = resolveResourceStatusPill(cortada(), 'not-indexed')!;
        const error = resolveResourceStatusPill(cortada({ extractionFailureReason: 'error' }), 'not-indexed')!;
        expect(pausa.textKey).toBe('status.paused');
        expect(error.textKey).toBe('status.failed');
        expect(pausa.tone).not.toBe(error.tone);
    });
});
