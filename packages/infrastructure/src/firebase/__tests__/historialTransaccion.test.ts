import { describe, it, expect, vi, beforeEach } from 'vitest';

const tx = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn() }));
vi.mock('firebase/firestore', async (orig) => {
    const real = (await orig()) as Record<string, unknown>;
    return {
        ...real,
        doc: vi.fn(() => 'ref'),
        serverTimestamp: () => 'TS',
        runTransaction: async (_db: unknown, fn: (t: typeof tx) => Promise<void>) => fn(tx),
    };
});
vi.mock('../../config/firebase', () => ({ db: {} }));

import { Timestamp } from 'firebase/firestore';
import { FirebaseSermonRepository } from '../FirebaseSermonRepository';

const ts = (d: Date) => Timestamp.fromDate(d);
const a = { date: new Date(2026, 7, 29, 11), location: 'Central', durationMinutes: 40 };
const b = { date: new Date(2026, 10, 29, 11), location: 'Retiro', durationMinutes: 35, occasion: 'Jóvenes' };
const otroDispositivo = { date: ts(new Date(2026, 11, 1, 11)), location: 'Tablet', durationMinutes: 30 };

beforeEach(() => {
    tx.get.mockReset();
    tx.update.mockReset();
});

describe('historial: corregir y borrar en una transacción (fase 5.2)', () => {
    it('REGRESIÓN: borra ESE registro y conserva lo que otro dispositivo agregó entretanto', async () => {
        tx.get.mockResolvedValue({ data: () => ({ preachingHistory: [{ ...a, date: ts(a.date) }, { ...b, date: ts(b.date) }, otroDispositivo] }) });
        await new FirebaseSermonRepository().replacePreachingLog('s1', a, null);
        const escrito = tx.update.mock.calls[0]![1].preachingHistory;
        expect(escrito).toHaveLength(2);
        expect(escrito.map((l: { location: string }) => l.location)).toEqual(['Retiro', 'Tablet']);
    });

    it('corrige en su lugar, sin campos undefined', async () => {
        tx.get.mockResolvedValue({ data: () => ({ preachingHistory: [{ ...a, date: ts(a.date) }, otroDispositivo] }) });
        await new FirebaseSermonRepository().replacePreachingLog('s1', a, { ...a, location: 'Campamento', notes: undefined });
        const escrito = tx.update.mock.calls[0]![1].preachingHistory;
        expect(escrito[0].location).toBe('Campamento');
        expect('notes' in escrito[0]).toBe(false);
        expect(escrito[1]).toBe(otroDispositivo);
    });

    it('si el registro ya no está (otro lo cambió), error y no escribe', async () => {
        tx.get.mockResolvedValue({ data: () => ({ preachingHistory: [otroDispositivo] }) });
        await expect(new FirebaseSermonRepository().replacePreachingLog('s1', a, null)).rejects.toThrow(/ya no está/);
        expect(tx.update).not.toHaveBeenCalled();
    });
});
