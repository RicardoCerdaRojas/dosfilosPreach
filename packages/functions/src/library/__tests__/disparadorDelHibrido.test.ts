import { describe, expect, it, vi } from 'vitest';

vi.mock('firebase-functions/v2/scheduler', () => ({ onSchedule: (_o: unknown, h: unknown) => h }));
vi.mock('../../emails/enviarCorreo', () => ({ enviarCorreo: vi.fn() }));

import {
    CLAVE_EXTRACCION_EN_LINEA,
    avisarConReclamo,
    claveDelAviso,
    cuotaUsada,
    gastoEnLineaDelMes,
    proyeccionDelMes,
    queAvisar,
    type CuentaSobreUmbral,
} from '../disparadorDelHibrido';

const { asuntoDelAviso, htmlDelAviso } = await import('../vigilarDisparadorDelHibrido');

const AHORA = new Date('2026-12-10T12:00:00Z');
const CUOTAS = new Map([['pro', 2500], ['basic', 800], ['prueba', 1000], ['free', 0]]);

const cuenta = (uid: string, proporcion: number): CuentaSobreUmbral => ({
    uid, email: `${uid}@x.cl`, planId: 'pro', usadas: proporcion * 2500, cuota: 2500, proporcion,
});

describe('gastoEnLineaDelMes', () => {
    it('suma solo la extracción en línea del mes; el lote y otros meses no cuentan', () => {
        expect(CLAVE_EXTRACCION_EN_LINEA).toBe('library_pdfExtraction');
        const dias = [
            { day: '2026-12-01', byFeature: { library_pdfExtraction: { usd: 3 }, library_batchReprocess: { usd: 50 } } },
            { day: '2026-12-02', byFeature: { library_pdfExtraction: { usd: 4.5 }, 'sermon.generate': { usd: 9 } } },
            { day: '2026-11-30', byFeature: { library_pdfExtraction: { usd: 100 } } },
            { day: '2026-12-03' },
        ];
        expect(gastoEnLineaDelMes(dias, '2026-12')).toBe(7.5);
    });

    it('un valor raro no envenena la suma', () => {
        expect(gastoEnLineaDelMes([{ day: '2026-12-01', byFeature: { library_pdfExtraction: { usd: Number.NaN } } }], '2026-12')).toBe(0);
    });
});

describe('proyeccionDelMes', () => {
    it('lineal a los días del mes', () => {
        expect(proyeccionDelMes(10, AHORA)).toBe(31);
        expect(proyeccionDelMes(14, new Date('2027-02-14T00:00:00Z'))).toBe(28);
    });
});

describe('cuotaUsada', () => {
    it('Pro pagado: usadas = cuota − saldo del plan', () => {
        const r = cuotaUsada({ uid: 'u1', email: 'a@b.cl', subscription: { id: 'sub_1', planId: 'pro', status: 'active' }, processingBalance: { planStandardPages: 1000 } }, CUOTAS, AHORA);
        expect(r).toEqual({ uid: 'u1', email: 'a@b.cl', planId: 'pro', usadas: 1500, cuota: 2500, proporcion: 0.6 });
    });

    it('prueba vigente (sin tarjeta): no se mide, aunque haya leído todo su cupo', () => {
        expect(cuotaUsada({ uid: 'u2', trial: { fin: new Date('2026-12-30') }, processingBalance: { planStandardPages: 0 } }, CUOTAS, AHORA)).toBeNull();
    });

    it('prueba dada desde el panel (trialing sin Stripe): no se mide', () => {
        expect(cuotaUsada({ uid: 'u3', subscription: { planId: 'pro', status: 'trialing', trialEnd: new Date('2026-12-30') }, processingBalance: { planStandardPages: 0 } }, CUOTAS, AHORA)).toBeNull();
    });

    it('prueba vencida que pasó a Pro pagado: se mide como cualquier Pro', () => {
        const r = cuotaUsada({ uid: 'u4', trial: { fin: new Date('2026-11-01') }, subscription: { id: 'sub_9', planId: 'pro', status: 'active' }, processingBalance: { planStandardPages: 1000 } }, CUOTAS, AHORA);
        expect(r?.planId).toBe('pro');
        expect(r?.proporcion).toBe(0.6);
    });

    it('Stripe en periodo de prueba (pagó con tarjeta, sin primer cobro): no se mide; su saldo es aún el de la prueba', () => {
        // Sin la regla saldría «1500 / 2500 · 60 %» sin haber leído nada.
        expect(cuotaUsada({ uid: 'u5', subscription: { id: 'sub_7', planId: 'pro', status: 'trialing' }, processingBalance: { planStandardPages: 1000 } }, CUOTAS, AHORA)).toBeNull();
    });

    it('Stripe tras el primer cobro (active): se mide contra la cuota de Pro', () => {
        const r = cuotaUsada({ uid: 'u6', subscription: { id: 'sub_7', planId: 'pro', status: 'active' }, processingBalance: { planStandardPages: 1000 } }, CUOTAS, AHORA);
        expect(r?.planId).toBe('pro');
        expect(r?.usadas).toBe(1500);
    });

    it('esencial, super admin, plan sin cuota o sin saldo escrito: no se mide', () => {
        expect(cuotaUsada({ uid: 'e', processingBalance: { planStandardPages: 0 } }, CUOTAS, AHORA)).toBeNull();
        expect(cuotaUsada({ uid: 'a', role: 'super_admin', subscription: { planId: 'pro', status: 'active' }, processingBalance: { planStandardPages: 0 } }, CUOTAS, AHORA)).toBeNull();
        expect(cuotaUsada({ uid: 'f', subscription: { planId: 'free', status: 'active' }, processingBalance: { planStandardPages: 0 } }, CUOTAS, AHORA)).toBeNull();
        expect(cuotaUsada({ uid: 's', subscription: { id: 'sub_1', planId: 'pro', status: 'active' } }, CUOTAS, AHORA)).toBeNull();
    });

    it('saldo por encima de la cuota (recarga, cambio de plan) no da uso negativo', () => {
        const r = cuotaUsada({ uid: 'u', subscription: { id: 'sub_1', planId: 'basic', status: 'active' }, processingBalance: { planStandardPages: 2500 } }, CUOTAS, AHORA);
        expect(r?.usadas).toBe(0);
    });
});

describe('queAvisar', () => {
    it('bajo los dos umbrales: nada', () => {
        const r = queAvisar({ mes: '2026-12', gastoEnLinea: 20, cuentas: [cuenta('a', 0.5), null], estado: null });
        expect(r.gasto).toBeNull();
        expect(r.cuentas).toEqual([]);
    });

    it('cruza el gasto: avisa una vez en el mes', () => {
        const r1 = queAvisar({ mes: '2026-12', gastoEnLinea: 20.01, cuentas: [], estado: null });
        expect(r1.gasto).toBe(20.01);
        const r2 = queAvisar({ mes: '2026-12', gastoEnLinea: 35, cuentas: [], estado: r1.estadoNuevo });
        expect(r2.gasto).toBeNull();
        expect(r2.estadoNuevo.gastoAvisado).toBe(true);
    });

    it('cuentas: solo las nuevas sobre el umbral, de mayor a menor uso, y se acumulan', () => {
        const r1 = queAvisar({ mes: '2026-12', gastoEnLinea: 0, cuentas: [cuenta('a', 0.51), cuenta('b', 0.9), cuenta('c', 0.2)], estado: null });
        expect(r1.cuentas.map((c) => c.uid)).toEqual(['b', 'a']);
        const r2 = queAvisar({ mes: '2026-12', gastoEnLinea: 0, cuentas: [cuenta('a', 0.7), cuenta('b', 0.95), cuenta('d', 0.6)], estado: r1.estadoNuevo });
        expect(r2.cuentas.map((c) => c.uid)).toEqual(['d']);
        expect(r2.estadoNuevo.cuentasAvisadas.sort()).toEqual(['a', 'b', 'd']);
    });

    it('mes nuevo: se reinicia y vuelve a avisar lo que siga sobre el umbral', () => {
        const estado = { mes: '2026-12', gastoAvisado: true, cuentasAvisadas: ['a'] };
        const r = queAvisar({ mes: '2027-01', gastoEnLinea: 25, cuentas: [cuenta('a', 0.8)], estado });
        expect(r.gasto).toBe(25);
        expect(r.cuentas.map((c) => c.uid)).toEqual(['a']);
        expect(r.estadoNuevo).toEqual({ mes: '2027-01', gastoAvisado: true, cuentasAvisadas: ['a'] });
    });

    it('sin nada nuevo, el estado del mes se conserva tal cual', () => {
        const estado = { mes: '2026-12', gastoAvisado: false, cuentasAvisadas: ['a'] };
        expect(queAvisar({ mes: '2026-12', gastoEnLinea: 1, cuentas: [], estado }).estadoNuevo).toEqual(estado);
    });
});

describe('correo del aviso', () => {
    it('el asunto nombra lo que cruzó', () => {
        expect(asuntoDelAviso(23.456, 0)).toContain('US$23.46');
        expect(asuntoDelAviso(null, 2)).toContain('2 cuenta(s) sobre el 50 %');
        expect(asuntoDelAviso(21, 1)).toContain(' · ');
    });

    it('el cuerpo escapa el correo de la cuenta y omite el bloque que no aplica', () => {
        const html = htmlDelAviso(null, 0, [{ ...cuenta('x', 0.6), email: '<b>@x.cl' }], '2026-12');
        expect(html).toContain('&lt;b&gt;@x.cl');
        expect(html).not.toContain('Gasto de extracción');
        expect(html).toContain('60 %');
        const soloGasto = htmlDelAviso(25, 40, [], '2026-12');
        expect(soloGasto).toContain('US$25.00');
        expect(soloGasto).toContain('~US$40.00');
        expect(soloGasto).not.toContain('<table');
    });
});

describe('avisarConReclamo (a lo más una vez por mes)', () => {
    const nuevo = { mes: '2026-12', gastoAvisado: true, cuentasAvisadas: ['a'] };
    const anterior = { mes: '2026-12', gastoAvisado: false, cuentasAvisadas: [] };

    it('reclama ANTES de enviar', async () => {
        const orden: string[] = [];
        await avisarConReclamo({
            estadoAnterior: anterior, estadoNuevo: nuevo,
            guardar: async (e) => { orden.push(`guardar:${e?.gastoAvisado}`); },
            enviar: async () => { orden.push('enviar'); },
        });
        expect(orden).toEqual(['guardar:true', 'enviar']);
    });

    it('si el envío falla, revierte al estado anterior y propaga el error', async () => {
        const guardados: unknown[] = [];
        await expect(avisarConReclamo({
            estadoAnterior: anterior, estadoNuevo: nuevo,
            guardar: async (e) => { guardados.push(e); },
            enviar: async () => { throw new Error('resend caído'); },
        })).rejects.toThrow('resend caído');
        expect(guardados).toEqual([nuevo, anterior]);
    });

    it('sin estado anterior, la reversión borra (null)', async () => {
        const guardados: unknown[] = [];
        await expect(avisarConReclamo({
            estadoAnterior: undefined, estadoNuevo: nuevo,
            guardar: async (e) => { guardados.push(e); },
            enviar: async () => { throw new Error('x'); },
        })).rejects.toThrow();
        expect(guardados).toEqual([nuevo, null]);
    });

    it('si el reclamo no se pudo escribir, no se envía', async () => {
        const enviar = vi.fn();
        await expect(avisarConReclamo({
            estadoAnterior: anterior, estadoNuevo: nuevo,
            guardar: async () => { throw new Error('firestore'); },
            enviar,
        })).rejects.toThrow('firestore');
        expect(enviar).not.toHaveBeenCalled();
    });
});

describe('claveDelAviso', () => {
    it('depende del mes y del contenido, no del orden ni de la fecha', () => {
        const k = claveDelAviso('2026-12', 25, [cuenta('b', 0.6), cuenta('a', 0.7)]);
        expect(k).toBe(claveDelAviso('2026-12', 31, [cuenta('a', 0.9), cuenta('b', 0.6)]));
        expect(k).not.toBe(claveDelAviso('2027-01', 25, [cuenta('a', 0.7), cuenta('b', 0.6)]));
        expect(k).not.toBe(claveDelAviso('2026-12', null, [cuenta('a', 0.7), cuenta('b', 0.6)]));
        expect(k).not.toBe(claveDelAviso('2026-12', 25, [cuenta('a', 0.7)]));
        expect(k.length).toBeLessThanOrEqual(64);
    });
});
