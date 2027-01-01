import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { cortarConexiones } from '../cortarConexiones';

describe('cortar las aplicaciones conectadas al cerrar la cuenta', () => {
    it('marca las vivas de ese usuario y no toca las ya cortadas', async () => {
        const viva = { data: () => ({ revocado: null }), ref: { update: vi.fn(async () => undefined) } };
        const cortada = { data: () => ({ revocado: 5 }), ref: { update: vi.fn(async () => undefined) } };
        const where = vi.fn(() => ({ get: async () => ({ docs: [viva, cortada] }) }));
        expect(await cortarConexiones({ collection: () => ({ where }) } as never, 'yo')).toBe(1);
        expect(where).toHaveBeenCalledWith('uid', '==', 'yo');
        expect(viva.ref.update).toHaveBeenCalledWith({ revocado: expect.any(Number) });
        expect(cortada.ref.update).not.toHaveBeenCalled();
    });

    it('los dos caminos de borrado la llaman', () => {
        for (const f of ['../requestAccountDeletion.ts', '../../admin/deleteUser.ts']) {
            expect(readFileSync(join(__dirname, f), 'utf8')).toMatch(/await cortarConexiones\(db, /);
        }
    });
});
