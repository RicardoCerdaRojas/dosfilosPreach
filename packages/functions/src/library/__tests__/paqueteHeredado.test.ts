import { describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({ getFirestore: () => ({}), FieldValue: {} }));
const { paqueteHeredado } = await import('../processingBalance');

describe('paqueteHeredado (forma vieja del saldo, sin balde de paquete)', () => {
    it('con el campo de paquete, manda el campo', () => {
        expect(paqueteHeredado(40, 900, 800)).toBe(40);
    });
    it('sin el campo: lo que sobra del plan es paquete (antes: todo el disponible)', () => {
        expect(paqueteHeredado(undefined, 900, 800)).toBe(100);
        expect(paqueteHeredado(undefined, 800, 800)).toBe(0);
    });
    it('perfil muy viejo, solo con el disponible: todo es paquete (sobrevive a la renovación)', () => {
        expect(paqueteHeredado(undefined, 500, 0)).toBe(500);
    });
    it('nunca negativo', () => {
        expect(paqueteHeredado(undefined, 100, 800)).toBe(0);
        expect(paqueteHeredado(undefined, undefined, 0)).toBe(0);
    });
});
