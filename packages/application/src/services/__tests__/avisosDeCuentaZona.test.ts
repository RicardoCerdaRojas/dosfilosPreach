import { describe, expect, it, vi } from 'vitest';

vi.mock('@dosfilos/infrastructure', () => ({ FirebaseAvisosDeCuentaRepository: class {} }));
const { AvisosDeCuentaService } = await import('../AvisosDeCuentaService');

function repo(guardada: string | null) {
    return { zonaHoraria: vi.fn().mockResolvedValue(guardada), guardarZonaHoraria: vi.fn().mockResolvedValue(undefined) };
}

describe('zona horaria del pastor (fase 3)', () => {
    it('la guarda solo si cambió', async () => {
        const r = repo('America/Lima');
        const s = new AvisosDeCuentaService(r as never);
        expect(await s.sincronizarZonaHoraria('u', 'America/Lima')).toBe(false);
        expect(r.guardarZonaHoraria).not.toHaveBeenCalled();
        expect(await s.sincronizarZonaHoraria('u', 'America/Santiago')).toBe(true);
        expect(r.guardarZonaHoraria).toHaveBeenCalledWith('u', 'America/Santiago');
    });

    it('la primera vez (sin zona) la guarda', async () => {
        const r = repo(null);
        expect(await new AvisosDeCuentaService(r as never).sincronizarZonaHoraria('u', 'America/Bogota')).toBe(true);
    });

    it('vacía o absurda: no escribe ni lee', async () => {
        const r = repo(null);
        const s = new AvisosDeCuentaService(r as never);
        expect(await s.sincronizarZonaHoraria('u', '')).toBe(false);
        expect(await s.sincronizarZonaHoraria('u', 'x'.repeat(65))).toBe(false);
        expect(r.zonaHoraria).not.toHaveBeenCalled();
    });
});
