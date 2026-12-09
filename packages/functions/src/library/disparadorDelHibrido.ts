import { createHash } from 'node:crypto';
import { safeMapKey } from '../llm/llmUsageRecorder';
import {
    PLAN_DE_RESPALDO,
    derechoEfectivo,
    normalizarEstadoStripe,
    type CuentaParaDerecho,
} from '../billing/derechoEfectivo';

/**
 * Disparador del híbrido «Leer ahora / Leer en las próximas horas».
 *
 * Decisión 2026-12-09 (byblos 01M9CCHTKAY86Z0S5WND0517YS): en 2027 Gemini 3.8
 * Flash duplica su precio y se ABSORBE; el híbrido (lectura en lote a mitad de
 * precio a cambio de esperar) se construye solo si pasa una de dos cosas:
 *
 * 1. La extracción EN LÍNEA gasta más de ~US$20 en un mes. Por debajo de eso,
 *    el ahorro del lote (la mitad) no paga lo que cuesta construirlo.
 * 2. Una cuenta usa más del 50 % de su cuota de páginas estándar. Es el caso
 *    caro: un Pro que agota 2500 páginas en línea cuesta más que su plan.
 *    Las cuentas en PRUEBA no cuentan (decisión 2026-12-09, al dejar la
 *    prueba en 1000 páginas): un solo libro de 540 páginas las pasa del 50 %
 *    (la mediana de los libros es 324 y uno de cada cuatro pasa de 500), así
 *    que con tráfico de campaña el aviso sonaría a diario sin decir nada. El
 *    costo de las pruebas lo vigila el disparador 1, que suma toda la lectura.
 *
 * Este módulo es la regla, PURO: entra lo leído de Firestore, sale qué avisar
 * y el estado nuevo de los avisos. La tarea programada solo lee, llama y escribe.
 */

export const UMBRAL_GASTO_EN_LINEA_USD = 20;
export const UMBRAL_CUOTA_USADA = 0.5;
export const RUTA_ESTADO_DEL_DISPARADOR = 'config/disparadorDelHibrido';

/**
 * La clave con que el medidor guarda la extracción en línea en `byFeature`.
 * El lote se guarda aparte (`library.batchReprocess`) y NO cuenta: es justo el
 * gasto que el híbrido busca agrandar.
 */
export const CLAVE_EXTRACCION_EN_LINEA = safeMapKey('library.pdfExtraction');

export interface DiaDeConsumo {
    day?: string;
    byFeature?: Record<string, { usd?: number } | undefined>;
}

/** Lo gastado en extracción en línea en los días del mes `YYYY-MM` (UTC). */
export function gastoEnLineaDelMes(dias: DiaDeConsumo[], mes: string): number {
    let total = 0;
    for (const d of dias) {
        if (!d.day?.startsWith(mes)) continue;
        const usd = Number(d.byFeature?.[CLAVE_EXTRACCION_EN_LINEA]?.usd ?? 0);
        if (Number.isFinite(usd) && usd > 0) total += usd;
    }
    return total;
}

/** Proyección lineal a fin de mes: lo gastado al ritmo de los días corridos. */
export function proyeccionDelMes(gasto: number, ahora: Date): number {
    const dia = ahora.getUTCDate();
    const diasDelMes = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth() + 1, 0)).getUTCDate();
    return dia > 0 ? (gasto / dia) * diasDelMes : gasto;
}

export interface CuentaLeida extends CuentaParaDerecho {
    uid: string;
    email?: string | null;
    processingBalance?: { planStandardPages?: unknown } | null;
}

export interface CuentaSobreUmbral {
    uid: string;
    email: string | null;
    planId: string;
    usadas: number;
    cuota: number;
    proporcion: number;
}

/**
 * Cuánto de su cuota estándar lleva una cuenta, o `null` si no aplica: el
 * esencial no tiene cuota y el super admin reprocesa a propósito (sus lecturas
 * no dicen nada del precio del producto). El plan sale de `derechoEfectivo`,
 * la misma regla que cobra; un plan sin documento cae a su respaldo.
 */
export function cuotaUsada(
    cuenta: CuentaLeida,
    cuotasPorPlan: ReadonlyMap<string, number>,
    ahora: Date,
): CuentaSobreUmbral | null {
    const derecho = derechoEfectivo(cuenta, ahora);
    if (derecho.situacion === 'esencial' || derecho.situacion === 'admin') return null;
    // Una prueba que lee mucho es la prueba haciendo su trabajo, no la señal
    // del híbrido (ver la cabecera).
    if (derecho.situacion === 'prueba') return null;
    // Stripe en periodo de prueba sale como «pago», pero sigue siendo prueba:
    // el webhook no da la cuota del plan hasta el primer cobro real, así que
    // el saldo es todavía el de la prueba (1000). Medido contra la cuota de
    // Pro (2500) daba «60 % usado» sin haber leído nada. (Un `trialing` sin
    // Stripe ya salió arriba como «prueba» o «esencial».)
    if (normalizarEstadoStripe(cuenta.subscription?.status) === 'trialing') return null;
    const planId = derecho.planId;
    const cuota = cuotasPorPlan.get(planId) ?? cuotasPorPlan.get(PLAN_DE_RESPALDO[planId] ?? '') ?? 0;
    if (cuota <= 0) return null;
    const quedanCrudo = Number(cuenta.processingBalance?.planStandardPages);
    // Sin saldo escrito todavía no hay consumo que medir: no se inventa.
    if (!Number.isFinite(quedanCrudo)) return null;
    const usadas = Math.min(cuota, Math.max(0, cuota - quedanCrudo));
    return { uid: cuenta.uid, email: cuenta.email ?? null, planId, usadas, cuota, proporcion: usadas / cuota };
}

/** Lo que ya se avisó este mes. Se guarda solo el uid: el documento es de config. */
export interface EstadoDelDisparador {
    mes: string;
    gastoAvisado: boolean;
    cuentasAvisadas: string[];
}

export interface QueAvisar {
    /** El gasto del mes, si cruzó el umbral y aún no se avisó; si no, `null`. */
    gasto: number | null;
    /** Cuentas que cruzaron el umbral y aún no se avisaron este mes. */
    cuentas: CuentaSobreUmbral[];
    /** El estado a guardar SOLO si el correo salió. */
    estadoNuevo: EstadoDelDisparador;
}

/**
 * Una vez por mes por disparador y por cuenta. Al cambiar el mes el estado se
 * reinicia: si en enero se sigue sobre el umbral, se vuelve a avisar, porque
 * «sigue pasando» es justamente el dato que sostiene construir el híbrido.
 */
export function queAvisar(entrada: {
    mes: string;
    gastoEnLinea: number;
    cuentas: Array<CuentaSobreUmbral | null>;
    estado: Partial<EstadoDelDisparador> | null | undefined;
}): QueAvisar {
    const mismoMes = entrada.estado?.mes === entrada.mes;
    const gastoYaAvisado = mismoMes && entrada.estado?.gastoAvisado === true;
    const avisadas = new Set(mismoMes ? entrada.estado?.cuentasAvisadas ?? [] : []);

    const cruzaGasto = entrada.gastoEnLinea > UMBRAL_GASTO_EN_LINEA_USD;
    const gasto = cruzaGasto && !gastoYaAvisado ? entrada.gastoEnLinea : null;

    const cuentas = entrada.cuentas
        .filter((c): c is CuentaSobreUmbral => c !== null && c.proporcion > UMBRAL_CUOTA_USADA && !avisadas.has(c.uid))
        .sort((a, b) => b.proporcion - a.proporcion);

    return {
        gasto,
        cuentas,
        estadoNuevo: {
            mes: entrada.mes,
            gastoAvisado: gastoYaAvisado || gasto !== null,
            cuentasAvisadas: [...avisadas, ...cuentas.map((c) => c.uid)],
        },
    };
}

/**
 * Clave de idempotencia del correo: el mes y QUÉ se avisa, no la fecha. Si el
 * mismo aviso se reintenta (la tarea falló después de que Resend lo aceptara),
 * Resend lo reconoce aunque cambie el día dentro de sus 24 h.
 */
export function claveDelAviso(mes: string, gasto: number | null, cuentas: CuentaSobreUmbral[]): string {
    const contenido = `${gasto !== null ? 'gasto' : ''}|${cuentas.map((c) => c.uid).sort().join(',')}`;
    return `disparador-hibrido-${mes}-${createHash('sha256').update(contenido).digest('hex').slice(0, 16)}`;
}

/**
 * Reclamar, enviar y, si el envío falla, devolver el estado anterior.
 *
 * El estado se escribe ANTES del correo: «a lo más una vez por mes» pesa más que
 * «al menos una vez». Si el envío falla se revierte y la próxima corrida lo
 * reintenta; si además falla la reversión (caso doble), ese aviso se pierde, que
 * es preferible a mandar el mismo correo todos los días del mes.
 */
export async function avisarConReclamo(p: {
    estadoAnterior: Partial<EstadoDelDisparador> | null | undefined;
    estadoNuevo: EstadoDelDisparador;
    guardar: (estado: Partial<EstadoDelDisparador> | null) => Promise<void>;
    enviar: () => Promise<void>;
}): Promise<void> {
    await p.guardar(p.estadoNuevo);
    try {
        await p.enviar();
    } catch (err) {
        await p.guardar(p.estadoAnterior ?? null).catch((e) =>
            console.error('[disparadorDelHibrido] no se pudo revertir el reclamo; este aviso se pierde', e),
        );
        throw err;
    }
}
