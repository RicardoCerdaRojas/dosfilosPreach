import { describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
    FieldValue: { serverTimestamp: () => 'ahora', increment: (n: number) => ({ inc: n }) },
}));
const { devolverPorServicioSinSaldo, reclamarReserva } = await import('../reservasDeExegesis');

/**
 * La transacción de la devolución sobre un Firestore de mentira: qué lee y qué
 * escribe. `rutas` guarda cada lectura, para comprobar que «restar» no toca al
 * usuario (40 citas cayendo a la vez lo encolaban).
 */
function fakeDb(reserva: Record<string, unknown> | null, usuario: Record<string, unknown> | null) {
    const lecturas: string[] = [];
    const escrituras: Array<[string, Record<string, unknown>]> = [];
    const ref = (path: string) => ({
        path,
        collection: (c: string) => ({ doc: (id: string) => ref(`${path}/${c}/${id}`) }),
    });
    const db = {
        collection: (c: string) => ({ doc: (id: string) => ref(`${c}/${id}`) }),
        runTransaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({
            get: async (r: { path: string }) => {
                lecturas.push(r.path);
                const datos = r.path.includes('exegesis_reservas') ? reserva : usuario;
                return { exists: datos !== null, data: () => datos };
            },
            update: (r: { path: string }, patch: Record<string, unknown>) => { escrituras.push([r.path, patch]); },
        }),
    };
    return { db: db as never, lecturas, escrituras };
}

const usada = (extra: Record<string, unknown> = {}) => ({
    operacion: 'composeVerse', costoUsd: 0.2, dePlan: 0.15, dePack: 0.05, etiquetas: ['exegesis.composeVerse'],
    maxLlamadas: 3, llamadas: 1, llmContactadoEn: 1, estado: 'usada', periodoDelPlan: 7, creada: 1, ...extra,
});
const conSaldo = (periodo = 7) => ({ processingBalance: { planExegesisUsd: 1, packExegesisUsd: 0, exegesisSpentTotalUsd: 0.5, exegesisPlanPeriodo: periodo } });

describe('devolverPorServicioSinSaldo', () => {
    it('la única llamada: devuelve plan y pack, y marca la reserva devuelta', async () => {
        const { db, escrituras } = fakeDb(usada(), conSaldo());
        await expect(devolverPorServicioSinSaldo(db, 'u', 'r1')).resolves.toEqual({ devueltoUsd: 0.2 });
        expect(escrituras).toContainEqual(['users/u', expect.objectContaining({
            'processingBalance.planExegesisUsd': 1.15, 'processingBalance.packExegesisUsd': 0.05, 'processingBalance.exegesisSpentTotalUsd': 0.3,
        })]);
        expect(escrituras).toContainEqual(['users/u/exegesis_reservas/r1', { estado: 'devuelta', llamadas: 0 }]);
    });

    it('si el plan se renovó desde la reserva, sólo vuelve lo del pack', async () => {
        const { db } = fakeDb(usada(), conSaldo(8));
        await expect(devolverPorServicioSinSaldo(db, 'u', 'r1')).resolves.toEqual({ devueltoUsd: 0.05 });
    });

    it('otra llamada ya llegó al modelo: resta esta, no devuelve ni lee al usuario', async () => {
        const { db, lecturas, escrituras } = fakeDb(usada({ llamadas: 3 }), conSaldo());
        await expect(devolverPorServicioSinSaldo(db, 'u', 'r1')).resolves.toEqual({ devueltoUsd: 0 });
        expect(lecturas).toEqual(['users/u/exegesis_reservas/r1']);
        expect(escrituras).toEqual([['users/u/exegesis_reservas/r1', { llamadas: 2 }]]);
    });

    it('ya devuelta o inexistente: nada', async () => {
        for (const reserva of [usada({ estado: 'devuelta' }), null]) {
            const { db, escrituras } = fakeDb(reserva, conSaldo());
            await expect(devolverPorServicioSinSaldo(db, 'u', 'r1')).resolves.toEqual({ devueltoUsd: 0 });
            expect(escrituras).toEqual([]);
        }
    });

    it('cuenta borrada: cierra la reserva sin devolver a nadie', async () => {
        const { db, escrituras } = fakeDb(usada(), null);
        await expect(devolverPorServicioSinSaldo(db, 'u', 'r1')).resolves.toEqual({ devueltoUsd: 0 });
        expect(escrituras).toEqual([['users/u/exegesis_reservas/r1', { estado: 'devuelta', llamadas: 0 }]]);
    });
});

describe('reclamarReserva contra una devolución en medio', () => {
    it('si la reserva usada quedó devuelta entre la lectura y el incremento, deshace y no la usa', async () => {
        const updates: Array<Record<string, unknown>> = [];
        const reserva = usada({ creada: Date.now() });
        const doc = {
            id: 'r1',
            data: () => reserva,
            updateTime: 't',
        };
        const refR = {
            update: async (patch: Record<string, unknown>) => { updates.push(patch); },
            // Leída de nuevo tras el incremento: otra llamada ya la devolvió.
            get: async () => ({ data: () => ({ ...reserva, estado: 'devuelta' }) }),
        };
        let lecturas = 0;
        const consulta = {
            where: () => consulta,
            // Primera lectura: la reserva usada. Segunda: ya no está vigente.
            get: async () => ({ docs: lecturas++ === 0 ? [doc] : [] }),
        };
        const db = {
            collection: () => ({
                doc: () => ({ collection: () => ({ ...consulta, doc: () => refR }) }),
            }),
        };
        await expect(reclamarReserva(db as never, 'u', 'exegesis.composeVerse')).resolves.toBeNull();
        expect(updates).toEqual([{ llamadas: { inc: 1 } }, { llamadas: { inc: -1 } }]);
    });
});
