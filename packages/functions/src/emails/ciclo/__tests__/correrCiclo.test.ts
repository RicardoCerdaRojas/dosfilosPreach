import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * El ciclo contra un Firestore de juguete: reclamo idempotente, el día 10 solo
 * a quien no estudió, el remitente del fundador y el reintento si falla el envío.
 */
const estudios = { sermons: 0, exegeticalPapers: 0 };
vi.mock('firebase-admin', () => {
    const coleccion = (nombre: string) => ({
        where: () => ({ limit: () => ({ get: async () => ({ empty: (estudios as Record<string, number>)[nombre] === 0 }) }) }),
        doc: (id: string) => ({ id }),
    });
    const db = { collection: coleccion, getAll: async (...refs: { id: string }[]) => refs.map((r) => ({ id: r.id, exists: false, get: () => undefined })) };
    return { firestore: Object.assign(() => db, {}), default: { firestore: () => db } };
});
vi.mock('firebase-functions/v2/scheduler', () => ({ onSchedule: (_o: unknown, h: unknown) => h }));
vi.mock('@react-email/render', () => ({ render: async () => '<html>cuerpo</html>' }));
const enviarCorreo = vi.fn();
vi.mock('../../enviarCorreo', () => ({ enviarCorreo: (...a: unknown[]) => enviarCorreo(...a) }));

const { Timestamp } = await import('firebase-admin/firestore');
const { atenderCuenta, REMITENTE_DEL_FUNDADOR } = await import('../../sendNurtureEmails');
const { vencimientos, claveCompleta } = await import('../calendario');

const D = 24 * 60 * 60 * 1000;
const INICIO = new Date('2026-12-01T18:30:00Z');
const FIN = new Date(INICIO.getTime() + 30 * D);
const ZONA = 'America/Santiago';

function cuentaFalsa(extra: Record<string, unknown> = {}) {
    const reclamos = new Map<string, Record<string, unknown>>();
    const refReclamo = (id: string) => ({
        id,
        create: async (v: Record<string, unknown>) => {
            if (reclamos.has(id)) throw new Error('ALREADY_EXISTS');
            reclamos.set(id, v);
        },
        set: async (v: Record<string, unknown>) => { reclamos.set(id, { ...reclamos.get(id), ...v }); },
        delete: async () => { reclamos.delete(id); },
    });
    const doc = {
        id: 'uid-1',
        data: () => ({
            email: 'pastor@iglesia.org', displayName: 'Juan Pérez', preferredLanguage: 'es',
            trial: { inicio: Timestamp.fromDate(INICIO), fin: Timestamp.fromDate(FIN), origen: 'alta' },
            ...extra,
        }),
        ref: {
            collection: (nombre: string) => nombre === 'settings'
                ? { doc: () => ({ get: async () => ({ get: (k: string) => (k === 'zonaHoraria' ? ZONA : undefined) }) }) }
                : { doc: refReclamo, get: async () => ({ docs: [...reclamos.keys()].map((id) => ({ id })) }) },
        },
    };
    return { doc, reclamos };
}
const resumen = () => ({ revisadas: 0, enviados: 0, baja: 0, omitidos: 0, errores: 0 });
const precios = { basic: 9, pro: 14.99, team: 44.99 };
const v = vencimientos(INICIO, FIN, ZONA);

describe('el ciclo de la prueba (sendNurtureEmails)', () => {
    beforeEach(() => {
        enviarCorreo.mockReset().mockResolvedValue({ enviado: true, id: 'em' });
        estudios.sermons = 0;
        estudios.exegeticalPapers = 0;
    });

    it('manda el del día 2 una sola vez aunque la tarea corra dos veces', async () => {
        const { doc, reclamos } = cuentaFalsa();
        const r = resumen();
        await atenderCuenta(doc as never, v.dia2, precios, r);
        await atenderCuenta(doc as never, new Date(v.dia2.getTime() + 60 * 60 * 1000), precios, r);
        expect(enviarCorreo).toHaveBeenCalledTimes(1);
        expect(enviarCorreo.mock.calls[0]![0]).toMatchObject({ para: 'pastor@iglesia.org', tipo: 'novedades', asunto: 'Tu biblioteca responde, y cada cita se comprueba' });
        expect(reclamos.get(claveCompleta('dia2', INICIO))).toMatchObject({ estado: 'enviado', zona: ZONA });
        expect(r.enviados).toBe(1);
    });

    it('dos corridas a la vez: el reclamo con create() deja enviar a una sola', async () => {
        const { doc } = cuentaFalsa();
        await Promise.all([
            atenderCuenta(doc as never, v.dia2, precios, resumen()),
            atenderCuenta(doc as never, v.dia2, precios, resumen()),
        ]);
        expect(enviarCorreo).toHaveBeenCalledTimes(1);
    });

    it('el del día 10 lo firma el fundador y las respuestas le llegan a él', async () => {
        const { doc } = cuentaFalsa();
        await atenderCuenta(doc as never, v.dia10, precios, resumen());
        expect(enviarCorreo.mock.calls[0]![0]).toMatchObject({ de: REMITENTE_DEL_FUNDADOR, responderA: 'ricardo@dosfilos.com', tipo: 'novedades' });
    });

    it('el del día 10 no sale si ya empezó un estudio o un trabajo, y no se vuelve a revisar', async () => {
        for (const col of ['sermons', 'exegeticalPapers'] as const) {
            estudios.sermons = 0; estudios.exegeticalPapers = 0; estudios[col] = 1;
            const { doc, reclamos } = cuentaFalsa();
            const r = resumen();
            await atenderCuenta(doc as never, v.dia10, precios, r);
            expect(enviarCorreo).not.toHaveBeenCalled();
            expect(r.omitidos).toBe(1);
            expect(reclamos.get(claveCompleta('dia10', INICIO))).toMatchObject({ estado: 'omitido' });
        }
    });

    it('los avisos del fin son «aviso» (llegan aunque se haya dado de baja de las novedades)', async () => {
        const { doc } = cuentaFalsa();
        await atenderCuenta(doc as never, v.faltan7, precios, resumen());
        expect(enviarCorreo.mock.calls[0]![0]).toMatchObject({ tipo: 'aviso', asunto: 'Te quedan 7 días de prueba' });
    });

    it('si el envío falla, suelta el reclamo y la corrida siguiente reintenta', async () => {
        const { doc, reclamos } = cuentaFalsa();
        enviarCorreo.mockRejectedValueOnce(new Error('Resend caído'));
        const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const r = resumen();
        await atenderCuenta(doc as never, v.dia5, precios, r);
        expect(r.errores).toBe(1);
        expect(reclamos.size).toBe(0);
        await atenderCuenta(doc as never, new Date(v.dia5.getTime() + 60 * 60 * 1000), precios, r);
        expect(enviarCorreo).toHaveBeenCalledTimes(2);
        expect(r.enviados).toBe(1);
        err.mockRestore();
    });

    it('quien se dio de baja de las novedades queda marcado y no se insiste', async () => {
        enviarCorreo.mockResolvedValue({ enviado: false, motivo: 'baja' });
        const { doc, reclamos } = cuentaFalsa();
        const r = resumen();
        await atenderCuenta(doc as never, v.dia5, precios, r);
        expect(r.baja).toBe(1);
        expect(reclamos.get(claveCompleta('dia5', INICIO))).toMatchObject({ estado: 'baja' });
    });

    it('el del día 30 solo a quien quedó en el acceso esencial (no a quien pagó)', async () => {
        const despues = new Date(FIN.getTime() + 60 * 60 * 1000);
        const vencida = cuentaFalsa();
        await atenderCuenta(vencida.doc as never, despues, precios, resumen());
        expect(enviarCorreo.mock.calls[0]![0]).toMatchObject({ asunto: 'Tu cuenta pasó a acceso esencial', tipo: 'aviso' });

        enviarCorreo.mockClear();
        const pagada = cuentaFalsa({
            subscription: { planId: 'pro', status: 'active', stripeSubscriptionId: 'sub_1', currentPeriodEnd: Timestamp.fromMillis(FIN.getTime() + 30 * D) },
        });
        await atenderCuenta(pagada.doc as never, despues, precios, resumen());
        expect(enviarCorreo).not.toHaveBeenCalled();
    });

    it('si se cruzan un aviso y una novedad, sale el aviso y la novedad queda descartada para siempre', async () => {
        const finCorto = new Date(INICIO.getTime() + 4 * D);
        const { doc, reclamos } = cuentaFalsa({ trial: { inicio: Timestamp.fromDate(INICIO), fin: Timestamp.fromDate(finCorto), origen: 'alta' } });
        const vc = vencimientos(INICIO, finCorto, ZONA);
        await atenderCuenta(doc as never, vc.manana, precios, resumen());
        await atenderCuenta(doc as never, new Date(vc.manana.getTime() + 60 * 60 * 1000), precios, resumen());
        expect(enviarCorreo).toHaveBeenCalledTimes(1);
        expect(enviarCorreo.mock.calls[0]![0]).toMatchObject({ asunto: 'Mañana termina tu prueba' });
        expect(reclamos.get(claveCompleta('dia2', INICIO))).toMatchObject({ estado: 'omitido', motivo: 'se-cruzo' });
    });

    it('sin correo o sin prueba: nada', async () => {
        for (const extra of [{ email: null }, { trial: null }]) {
            const { doc } = cuentaFalsa(extra);
            await atenderCuenta(doc as never, v.dia2, precios, resumen());
        }
        expect(enviarCorreo).not.toHaveBeenCalled();
    });
});
