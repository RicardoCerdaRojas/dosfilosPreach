/**
 * Reconocer, en el navegador, que el servidor pausó una función por el acceso
 * esencial (relanzamiento, fase 2). Llega de tres formas:
 *   - callable (`runLlmPrompt`, «Consultar»): `details.code`;
 *   - streaming (Tutores, asistente del sermón): 403 con `{ code }` en el cuerpo;
 *   - errores con nombre propio que ya arma el cliente (`CuotaAgotada`).
 */
export type MotivoDePausa = 'pausada' | 'cuota';

export interface PausaDelEsencial {
    motivo: MotivoDePausa;
    /** La etiqueta de la función que se pausó, si el servidor la dijo. */
    feature: string | null;
}

const POR_CODIGO: Record<string, MotivoDePausa> = { 'funcion-pausada': 'pausada', 'cuota-agotada': 'cuota' };
const POR_NOMBRE: Record<string, MotivoDePausa> = { FuncionPausada: 'pausada', CuotaAgotada: 'cuota' };

export function leerPausa(err: unknown): PausaDelEsencial | null {
    if (!err || typeof err !== 'object') return null;
    const e = err as { name?: unknown; message?: unknown; details?: { code?: unknown; feature?: unknown } | null };
    const codigo = typeof e.details?.code === 'string' ? e.details.code : null;
    const feature = typeof e.details?.feature === 'string' ? e.details.feature : null;
    if (codigo && POR_CODIGO[codigo]) return { motivo: POR_CODIGO[codigo]!, feature };
    if (typeof e.name === 'string' && POR_NOMBRE[e.name]) return { motivo: POR_NOMBRE[e.name]!, feature };
    if (typeof e.message === 'string') {
        const m = /"code"\s*:\s*"(funcion-pausada|cuota-agotada)"/.exec(e.message);
        const f = /"feature"\s*:\s*"([^"]+)"/.exec(e.message);
        if (m) return { motivo: POR_CODIGO[m[1]!]!, feature: feature ?? f?.[1] ?? null };
    }
    return null;
}
