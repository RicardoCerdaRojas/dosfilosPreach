import { describe, expect, it, vi } from 'vitest';

vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('../../config/appCheckOptions', () => ({ appCheckCallableOptions: () => ({}) }));
vi.mock('firebase-admin/firestore', () => ({ getFirestore: () => ({}), Timestamp: class {} }));

const { armarEmbudo, armarRegalo, lunesDe } = await import('../embudoDelRelanzamiento');

const AHORA = new Date('2026-12-16T12:00:00Z'); // miércoles
const dia = (iso: string) => new Date(`${iso}T15:00:00Z`);
const vacio = { sermon: new Set<string>(), estudio: new Set<string>(), consulta: new Set<string>() };
const cuenta = (id: string, creada: string | null, extra: Partial<{ conPrueba: boolean; pagando: boolean; excluida: boolean }> = {}) =>
    ({ id, creada: creada ? dia(creada) : null, conPrueba: false, pagando: false, excluida: false, ...extra });

describe('lunesDe', () => {
    it('lleva cualquier día a su lunes (UTC)', () => {
        expect(lunesDe(dia('2026-12-16'))).toBe('2026-12-14');
        expect(lunesDe(dia('2026-12-14'))).toBe('2026-12-14');
        expect(lunesDe(dia('2026-12-20'))).toBe('2026-12-14');
    });
});

describe('armarEmbudo', () => {
    it('cohortes semanales: altas, prueba, activación (por tipo) y pago', () => {
        const r = armarEmbudo({
            cuentas: [
                cuenta('a', '2026-12-15', { conPrueba: true }),
                cuenta('b', '2026-12-16', { conPrueba: true, pagando: true }),
                cuenta('c', '2026-12-08', { conPrueba: true }),
                cuenta('admin', '2026-12-15', { excluida: true }),
                cuenta('vieja', null),
            ],
            eventos: [
                { nombre: 'payment_succeeded', fecha: dia('2026-12-20'), userId: 'c', sessionId: null, delServidor: true },
                // Un cobro que no escribió el servidor no cuenta (revisión).
                { nombre: 'payment_succeeded', fecha: dia('2026-12-20'), userId: 'a', sessionId: null, delServidor: false },
                // Elegir plan en la prueba no es pagar.
                { nombre: 'checkout_completed', fecha: dia('2026-12-20'), userId: 'a', sessionId: null, delServidor: true },
            ],
            activaciones: { sermon: new Set(['a']), estudio: new Set(['a', 'c']), consulta: new Set<string>() },
            ahora: AHORA,
            semanas: 2,
        });
        expect(r.semanas.map((s) => s.inicio)).toEqual(['2026-12-07', '2026-12-14']);
        expect(r.semanas[1]).toMatchObject({ altas: 2, conPrueba: 2, activadas: 1, activacion: { sermon: 1, estudio: 1, consulta: 0 }, pagaron: 1 });
        // «c» pagó por el cobro del servidor (aunque hoy no figure pagando).
        expect(r.semanas[0]).toMatchObject({ altas: 1, activadas: 1, pagaron: 1 });
        expect(r.sinFecha).toBe(1);
    });

    it('arriba del embudo cuenta sesiones distintas: recargar no suma visitas', () => {
        const r = armarEmbudo({
            cuentas: [],
            eventos: [
                { nombre: 'landing_view', fecha: dia('2026-12-15'), userId: null, sessionId: 's1' },
                { nombre: 'landing_view', fecha: dia('2026-12-15'), userId: null, sessionId: 's1' },
                { nombre: 'landing_view', fecha: dia('2026-12-16'), userId: null, sessionId: 's2' },
                { nombre: 'register_started', fecha: dia('2026-12-16'), userId: null, sessionId: 's2' },
                { nombre: 'landing_view', fecha: dia('2026-11-01'), userId: null, sessionId: 's9' },
                // Sin sessionStorage: dos visitantes distintos, no uno.
                { nombre: 'landing_view', fecha: dia('2026-12-15'), userId: null, sessionId: 'no-storage' },
                { nombre: 'landing_view', fecha: dia('2026-12-16'), userId: null, sessionId: 'no-storage' },
            ],
            activaciones: vacio,
            ahora: AHORA,
            semanas: 2,
        });
        expect(r.semanas[1]).toMatchObject({ visitas: 4, registrosIniciados: 1 });
        expect(r.semanas[0]!.visitas).toBe(0);
    });
});

describe('la fila del regalo del relanzamiento (fase 5)', () => {
    const regalada = (id: string, extra: Partial<{ ultimoIngreso: Date | null; pagando: boolean }> = {}) =>
        ({ id, inicio: dia('2026-12-10'), ultimoIngreso: null, pagando: false, ...extra });

    it('solo cuenta lo que pasó DESPUÉS del regalo: un sermón de hace un año no es activación', () => {
        const r = armarRegalo({
            cuentas: [regalada('vieja'), regalada('activa'), regalada('entro', { ultimoIngreso: dia('2026-12-12') }), regalada('antes', { ultimoIngreso: dia('2026-12-01') })],
            activaciones: new Map([
                ['vieja', [dia('2025-11-02')]],
                ['activa', [dia('2025-11-02'), dia('2026-12-11')]],
            ]),
            eventos: [],
        });
        expect(r).toEqual({ recibieron: 4, volvieron: 2, activaron: 1, pagaron: 0 });
    });

    it('pagó: suscripción activa ya cobrada, o un cobro del servidor después del regalo', () => {
        const pago = (userId: string, fecha: string, delServidor = true) => ({ nombre: 'payment_succeeded', fecha: dia(fecha), userId, sessionId: null, delServidor });
        const r = armarRegalo({
            cuentas: [regalada('stripe', { pagando: true }), regalada('cobro'), regalada('cobroViejo'), regalada('delNavegador')],
            activaciones: new Map(),
            eventos: [pago('cobro', '2026-12-15'), pago('cobroViejo', '2026-04-01'), pago('delNavegador', '2026-12-15', false)],
        });
        expect(r.pagaron).toBe(2);
    });
});
