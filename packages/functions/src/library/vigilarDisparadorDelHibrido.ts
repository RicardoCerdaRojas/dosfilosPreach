import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore, FieldPath, FieldValue } from 'firebase-admin/firestore';
import { enviarCorreo } from '../emails/enviarCorreo';
import { APP_URL } from '../config/urls';
import { usageMonthKey } from '../llm/llmUsageRecorder';
import {
    RUTA_ESTADO_DEL_DISPARADOR,
    UMBRAL_CUOTA_USADA,
    UMBRAL_GASTO_EN_LINEA_USD,
    avisarConReclamo,
    claveDelAviso,
    cuotaUsada,
    gastoEnLineaDelMes,
    proyeccionDelMes,
    queAvisar,
    type CuentaLeida,
    type CuentaSobreUmbral,
    type DiaDeConsumo,
    type EstadoDelDisparador,
} from './disparadorDelHibrido';

const ADMIN_EMAIL = 'rdocerda@gmail.com';
const SENDER_EMAIL = 'DosFilos <onboarding@dosfilos.com>';

/**
 * Vigila cada día los dos disparadores del híbrido de lectura (ver
 * `disparadorDelHibrido.ts`) y avisa al administrador la primera vez en el mes
 * que se cruza cada uno. Sin esto el disparador dependía de que alguien abriera
 * el panel de costos justo el mes en que pasara.
 *
 * Diario y no por hora: la decisión que dispara es construir algo, no apagar un
 * incendio; enterarse al día siguiente alcanza.
 *
 * A las 23:30 UTC y no de mañana: los meses del medidor son UTC y cada corrida
 * evalúa solo el mes en curso. Corriendo temprano, lo gastado la tarde del
 * último día de un mes no lo vería nadie (al día siguiente ya es otro mes).
 * Así quedan fuera solo los últimos 30 minutos.
 */
export const vigilarDisparadorDelHibrido = onSchedule(
    {
        schedule: 'every day 23:30',
        timeZone: 'UTC',
        secrets: ['RESEND_API_KEY', 'CORREO_FIRMA'],
        region: 'us-central1',
        memory: '256MiB',
    },
    async () => {
        const db = getFirestore();
        const ahora = new Date();
        const mes = usageMonthKey(ahora);

        const [diasSnap, planesSnap, usuariosSnap, estadoSnap] = await Promise.all([
            db.collection('llmUsageDaily').where(FieldPath.documentId(), '>=', `${mes}-01`).limit(40).get(),
            db.collection('plans').get(),
            db.collection('users').get(),
            db.doc(RUTA_ESTADO_DEL_DISPARADOR).get(),
        ]);

        const dias: DiaDeConsumo[] = diasSnap.docs.map((d) => ({ day: d.id, byFeature: d.data().byFeature }));
        const gastoEnLinea = gastoEnLineaDelMes(dias, mes);

        const cuotasPorPlan = new Map<string, number>(
            planesSnap.docs.map((p) => [p.id, Math.max(0, Number(p.data().limits?.standardPagesPerMonth) || 0)]),
        );
        const cuentas = usuariosSnap.docs.map((u) =>
            cuotaUsada({ ...(u.data() as Omit<CuentaLeida, 'uid'>), uid: u.id }, cuotasPorPlan, ahora),
        );

        const aviso = queAvisar({
            mes,
            gastoEnLinea,
            cuentas,
            estado: estadoSnap.data() as Partial<EstadoDelDisparador> | undefined,
        });

        const resumen = { mes, gastoEnLinea: redondear(gastoEnLinea), cuentasSobreUmbral: aviso.cuentas.length, avisaGasto: aviso.gasto !== null };
        if (aviso.gasto === null && aviso.cuentas.length === 0) {
            console.log('[disparadorDelHibrido] nada nuevo que avisar', resumen);
            return;
        }

        const estadoAnterior = estadoSnap.data() as Partial<EstadoDelDisparador> | undefined;
        const ref = db.doc(RUTA_ESTADO_DEL_DISPARADOR);
        await avisarConReclamo({
            estadoAnterior,
            estadoNuevo: aviso.estadoNuevo,
            guardar: async (estado) => {
                if (estado) await ref.set({ ...estado, actualizadoEn: FieldValue.serverTimestamp() });
                else await ref.delete();
            },
            enviar: async () => {
                await enviarCorreo({
                    de: SENDER_EMAIL,
                    para: ADMIN_EMAIL,
                    asunto: asuntoDelAviso(aviso.gasto, aviso.cuentas.length),
                    html: htmlDelAviso(aviso.gasto, proyeccionDelMes(gastoEnLinea, ahora), aviso.cuentas, mes),
                    tipo: 'aviso',
                    idempotencia: claveDelAviso(mes, aviso.gasto, aviso.cuentas),
                });
            },
        });
        console.log('[disparadorDelHibrido] aviso enviado', resumen);
    },
);

export function asuntoDelAviso(gasto: number | null, cuentas: number): string {
    const partes: string[] = [];
    if (gasto !== null) partes.push(`extracción en línea US$${redondear(gasto)} este mes`);
    if (cuentas > 0) partes.push(`${cuentas} cuenta(s) sobre el ${UMBRAL_CUOTA_USADA * 100} % de su cuota`);
    return `[DosFilos] Disparador del híbrido de lectura: ${partes.join(' · ')}`;
}

export function htmlDelAviso(gasto: number | null, proyeccion: number, cuentas: CuentaSobreUmbral[], mes: string): string {
    const celda = 'padding:8px 12px;border-bottom:1px solid #eee;';
    const bloqueGasto = gasto === null ? '' : `
    <p style="margin:0 0 16px 0;">
        <strong>Gasto de extracción en línea en ${escapar(mes)}: US$${redondear(gasto)}</strong>
        (umbral US$${UMBRAL_GASTO_EN_LINEA_USD}; al ritmo actual, ~US$${redondear(proyeccion)} a fin de mes).
        El lote no se cuenta.
    </p>`;
    const bloqueCuentas = cuentas.length === 0 ? '' : `
    <p style="margin:0 0 8px 0;">Cuentas sobre el ${UMBRAL_CUOTA_USADA * 100} % de su cuota de páginas estándar (sin contar las cuentas en prueba):</p>
    <table style="width:100%;border-collapse:collapse;border-top:1px solid #eee;margin:0 0 16px 0;">
        <thead><tr style="background:#fafafa;text-align:left;">
            <th style="${celda}">Cuenta</th><th style="${celda}">Plan</th><th style="${celda}text-align:right;">Páginas</th><th style="${celda}text-align:right;">Uso</th>
        </tr></thead>
        <tbody>${cuentas.map((c) => `
            <tr>
                <td style="${celda}font-family:monospace;">${escapar(c.email ?? c.uid)}</td>
                <td style="${celda}">${escapar(c.planId)}</td>
                <td style="${celda}text-align:right;">${c.usadas.toLocaleString('es')} / ${c.cuota.toLocaleString('es')}</td>
                <td style="${celda}text-align:right;"><strong>${Math.round(c.proporcion * 100)} %</strong></td>
            </tr>`).join('')}
        </tbody>
    </table>`;

    return `<!DOCTYPE html>
<html>
<body style="font-family:-apple-system,system-ui,sans-serif;color:#222;max-width:640px;margin:24px auto;">
    <h2 style="margin:0 0 8px 0;">Se cruzó el disparador del híbrido de lectura</h2>
    <p style="color:#555;margin:0 0 16px 0;">
        La decisión del 2026-12-09 fue absorber el precio de 2027 y construir el híbrido
        «Leer ahora / Leer en las próximas horas» (lote a mitad de precio) solo si pasaba esto.
        Mira si es un pico aislado o una tendencia antes de decidir.
    </p>${bloqueGasto}${bloqueCuentas}
    <p style="margin:24px 0 0 0;">
        <a href="${APP_URL}/dashboard/admin/llm-cost"
           style="display:inline-block;padding:10px 16px;background:#111;color:#fff;text-decoration:none;border-radius:6px;">
            Abrir el panel de costos
        </a>
    </p>
    <p style="color:#888;font-size:12px;margin:16px 0 0 0;">Se avisa una vez por mes por disparador y por cuenta.</p>
</body>
</html>`;
}

function redondear(usd: number): string {
    return (Math.round(usd * 100) / 100).toFixed(2);
}

function escapar(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
