import { describe, expect, it, vi } from 'vitest';

vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('../../config/appCheckOptions', () => ({ appCheckCallableOptions: () => ({}) }));
/**
 * Firestore de mentira para la función completa: cada consulta devuelve SOLO
 * los campos que pidió con `select`, como la real. Así un nombre de campo
 * equivocado (p. ej. `createdAt` en `library_consultations`, que guarda
 * `creada`/`actualizada`) deja la cifra en cero y la prueba lo ve.
 */
const colecciones = new Map<string, Array<[string, Record<string, unknown>]>>();
function proyectar(datos: Record<string, unknown>, campos: string[]): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const c of campos) {
        const [raiz, hoja] = c.split('.');
        const v = datos[raiz!];
        if (v === undefined) continue;
        if (!hoja) out[raiz!] = v;
        else if (v && typeof v === 'object' && hoja in v) out[raiz!] = { ...(out[raiz!] as object), [hoja]: (v as Record<string, unknown>)[hoja] };
    }
    return out;
}
const consulta = (c: string) => {
    const q = {
        where: () => q,
        select: (...campos: string[]) => ({
            get: async () => ({
                docs: (colecciones.get(c) ?? []).map(([id, d]) => {
                    const p = proyectar(d, campos);
                    return { id, data: () => p, get: (k: string) => k.split('.').reduce<unknown>((o, x) => (o as Record<string, unknown> | undefined)?.[x], p) };
                }),
            }),
        }),
        doc: (id: string) => ({ get: async () => { const d = (colecciones.get(c) ?? []).find(([i]) => i === id)?.[1]; return { exists: !!d, get: (k: string) => d?.[k] }; } }),
    };
    return q;
};
vi.mock('firebase-admin/firestore', () => ({
    getFirestore: () => ({ collection: consulta }),
    Timestamp: class { static fromDate(d: Date) { return d; } },
}));

const { armarEmbudo, armarRegalo, lunesDe, embudoDelRelanzamiento } = await import('../embudoDelRelanzamiento');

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

describe('embudoDelRelanzamiento (la función, con los campos reales de cada colección)', () => {
    it('REVISIÓN fase 5: la consulta a la biblioteca y la última página vista cuentan para el regalo', async () => {
        const inicio = new Date(Date.now() - 5 * 86_400_000);
        const despues = { toDate: () => new Date(Date.now() - 86_400_000) };
        const antes = { toDate: () => new Date(Date.now() - 400 * 86_400_000) };
        colecciones.clear();
        colecciones.set('users', [
            ['admin', { role: 'super_admin' }],
            // Volvió con la sesión guardada (sin formulario de ingreso) y consultó su biblioteca.
            ['a', { createdAt: antes, trial: { inicio: { toDate: () => inicio }, origen: 'regalo' }, analytics: { lastLoginAt: antes, lastActivityAt: despues } }],
            // Hizo una pregunta nueva en una consulta vieja.
            ['b', { createdAt: antes, trial: { inicio: { toDate: () => inicio }, origen: 'regalo' } }],
            // Solo entró con la sesión guardada: volvió, pero no se activó.
            ['d', { createdAt: antes, trial: { inicio: { toDate: () => inicio }, origen: 'regalo' }, analytics: { lastLoginAt: antes, lastActivityAt: despues } }],
            // No hizo nada después del regalo.
            ['c', { createdAt: antes, trial: { inicio: { toDate: () => inicio }, origen: 'regalo' }, analytics: { lastLoginAt: antes } }],
        ]);
        colecciones.set('library_consultations', [
            ['q1', { userId: 'a', creada: despues, actualizada: despues }],
            ['q2', { userId: 'b', creada: antes, actualizada: despues }],
            ['q3', { userId: 'c', creada: antes, actualizada: antes }],
        ]);
        const r = await (embudoDelRelanzamiento as unknown as (x: unknown) => Promise<{ regalo: Record<string, number> }>)({ auth: { uid: 'admin' }, data: {} });
        expect(r.regalo).toEqual({ recibieron: 4, volvieron: 3, activaron: 2, pagaron: 0 });
    });
});
