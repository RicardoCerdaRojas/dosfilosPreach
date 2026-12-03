import { leerPausa, type PausaDelEsencial } from '@dosfilos/domain';

/**
 * Un solo punto por donde pasan las pausas del acceso esencial (fase 2): los
 * clientes del asistente (callable y streaming) avisan aquí, y la web abre UN
 * diálogo que dice qué haría la función y ofrece elegir plan, en vez de que
 * cada pantalla muestre un error distinto. El error sigue subiendo igual: el
 * aviso no cambia el flujo de quien llamó.
 */
type Oyente = (pausa: PausaDelEsencial) => void;
const oyentes = new Set<Oyente>();

export function escucharPausas(oyente: Oyente): () => void {
    oyentes.add(oyente);
    return () => { oyentes.delete(oyente); };
}

/** Si el error es una pausa del esencial, avisa. Devuelve la pausa o null. */
export function avisarSiEsPausa(err: unknown): PausaDelEsencial | null {
    const pausa = leerPausa(err);
    if (pausa) for (const o of oyentes) { try { o(pausa); } catch { /* un oyente roto no tapa el error */ } }
    return pausa;
}
