import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Aprobación en lote de niveles doctrinales (2026-12-05): se aprueba
 * exactamente lo que el fundador tiene a la vista, solo si tiene nivel y no
 * estaba revisado, y el nivel no se toca.
 */
const secciones: Record<string, Record<string, unknown> | undefined> = {};
let rol = 'super_admin';
const actualizaciones: Array<{ ruta: string; datos: Record<string, unknown> }> = [];
const auditoria: unknown[] = [];
let lotes = 0;
vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('../../../config/appCheckOptions', () => ({ appCheckCallableOptions: () => ({}) }));
vi.mock('../../auditLog', () => ({ writeAuditLog: (e: unknown) => { auditoria.push(e); } }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => '__ahora__' } }));
vi.mock('firebase-admin', () => {
    const docRef = (ruta: string): any => ({
        ruta,
        id: ruta.split('/').pop(),
        get: async () => ({ exists: true, data: () => ({ role: rol }) }),
        collection: (c: string) => ({ doc: (id: string) => docRef(`${ruta}/${c}/${id}`) }),
    });
    return {
        firestore: () => ({
            collection: (c: string) => ({ doc: (id: string) => docRef(`${c}/${id}`) }),
            getAll: async (...refs: Array<{ ruta: string; id: string }>) =>
                refs.map((r) => {
                    const d = secciones[r.id];
                    return { id: r.id, exists: d !== undefined, data: () => d };
                }),
            batch: () => {
                lotes++;
                const pendientes: typeof actualizaciones = [];
                return {
                    update: (ref: { ruta: string }, datos: Record<string, unknown>) => { pendientes.push({ ruta: ref.ruta, datos }); },
                    commit: async () => { actualizaciones.push(...pendientes); },
                };
            },
        }),
    };
});

const { approveConfessionDoctrineLevels, validarPedido, MAX_SECCIONES } = await import('../approveDoctrineLevels');
const aprobar = (data: unknown, auth: unknown = { uid: 'admin' }) =>
    (approveConfessionDoctrineLevels as unknown as (r: unknown) => Promise<{ approved: number; skipped: number }>)({ auth, data });

beforeEach(() => {
    for (const k of Object.keys(secciones)) delete secciones[k];
    Object.assign(secciones, {
        '1.1': { doctrineLevel: 'core', reviewStatus: 'pending-pastoral-review' },
        '1.2': { doctrineLevel: 'distinctive', reviewStatus: 'pending-pastoral-review' },
        '1.3': { doctrineLevel: 'core', reviewStatus: 'reviewed' },
        '1.4': { reviewStatus: undefined },
        '1.5': { doctrineLevel: 'core' }, // credos antiguos: nivel sin estado de revisión
    });
    rol = 'super_admin';
    actualizaciones.length = 0;
    auditoria.length = 0;
    lotes = 0;
});

const v = (sectionId: string, doctrineLevel = 'core') => ({ sectionId, doctrineLevel });

describe('approveConfessionDoctrineLevels', () => {
    it('marca revisadas solo las que tienen nivel y estaban pendientes; no toca el nivel', async () => {
        const r = await aprobar({ confessionId: 'wcf', sections: [v('1.1'), v('1.2', 'distinctive'), v('1.3'), v('1.4'), v('1.5'), v('no-existe')] });
        expect(r).toEqual({ success: true, approved: 3, skipped: 3 });
        expect(actualizaciones.map((a) => a.ruta)).toEqual([
            'confessions/wcf/sections/1.1',
            'confessions/wcf/sections/1.2',
            'confessions/wcf/sections/1.5',
        ]);
        for (const a of actualizaciones) {
            expect(a.datos).toEqual({ reviewStatus: 'reviewed', updatedAt: '__ahora__' });
        }
        expect(lotes).toBe(1);
        expect(auditoria).toEqual([expect.objectContaining({
            action: 'core_library.approve_doctrine_levels',
            details: { confessionId: 'wcf', approved: 3, sectionIds: ['1.1', '1.2', '1.5'] },
        })]);
    });

    it('si el nivel cambió desde que lo vio (re-etiquetado en curso), esa no se aprueba', async () => {
        // En pantalla 1.2 decía «core»; mientras tanto el re-etiquetado la pasó a «distinctive».
        const r = await aprobar({ confessionId: 'wcf', sections: [v('1.1'), v('1.2', 'core')] });
        expect(r).toEqual({ success: true, approved: 1, skipped: 1 });
        expect(actualizaciones.map((a) => a.ruta)).toEqual(['confessions/wcf/sections/1.1']);
    });

    it('un nivel guardado fuera de los tres válidos no se aprueba', async () => {
        secciones['1.6'] = { doctrineLevel: 'otro', reviewStatus: 'pending-pastoral-review' };
        await expect(aprobar({ confessionId: 'wcf', sections: [{ sectionId: '1.6', doctrineLevel: 'otro' }] })).rejects.toThrow(/valid doctrineLevel/);
        expect(actualizaciones).toHaveLength(0);
    });

    it('nada que aprobar: no escribe', async () => {
        const r = await aprobar({ confessionId: 'wcf', sections: [v('1.3')] });
        expect(r).toEqual({ success: true, approved: 0, skipped: 1 });
        expect(lotes).toBe(0);
    });

    it('solo un super admin', async () => {
        rol = 'pastor';
        await expect(aprobar({ confessionId: 'wcf', sections: [v('1.1')] })).rejects.toThrow(/super admins/);
        await expect(aprobar({ confessionId: 'wcf', sections: [v('1.1')] }, null)).rejects.toThrow(/authenticated/);
        expect(actualizaciones).toHaveLength(0);
    });

    it('las repetidas cuentan una vez', async () => {
        const r = await aprobar({ confessionId: 'wcf', sections: [v('1.1'), v('1.1')] });
        expect(r).toEqual({ success: true, approved: 1, skipped: 0 });
    });
});

describe('validarPedido', () => {
    it.each([
        [undefined, /confessionId/],
        [{ confessionId: 'a/b', sections: [v('1.1')] }, /confessionId/],
        [{ confessionId: 'wcf' }, /non-empty/],
        [{ confessionId: 'wcf', sections: [] }, /non-empty/],
        [{ confessionId: 'wcf', sections: [v('a/b')] }, /plain sectionId/],
        [{ confessionId: 'wcf', sections: [v('..')] }, /plain sectionId/],
        [{ confessionId: 'wcf', sections: [v('__x__')] }, /plain sectionId/],
        [{ confessionId: 'wcf', sections: [{ sectionId: 3, doctrineLevel: 'core' }] }, /plain sectionId/],
        [{ confessionId: 'wcf', sections: [{ sectionId: '1.1' }] }, /valid doctrineLevel/],
        [{ confessionId: 'wcf', sections: [null] }, /plain sectionId/],
        [{ confessionId: 'wcf', sections: Array.from({ length: MAX_SECCIONES + 1 }, (_, i) => v(`s${i}`)) }, /At most/],
    ])('rechaza %#', (data, error) => {
        expect(() => validarPedido(data as never)).toThrow(error);
    });

    it('el más largo (Catecismo Mayor, 196) cabe, y en un solo lote de Firestore (500)', () => {
        expect(MAX_SECCIONES).toBeGreaterThanOrEqual(196);
        expect(MAX_SECCIONES).toBeLessThanOrEqual(500);
    });
});
