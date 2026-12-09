import type { LibraryResourceEntity } from '@dosfilos/domain';

/**
 * ¿La tarjeta ofrece «Reanudar»?
 *
 * Espejo de `planDeReanudacion` en functions, que es quien decide de verdad: si
 * aquí sobra un caso, el servidor lo rechaza con un mensaje; si falta, el
 * usuario pierde la salida barata y reprocesa el libro entero. Por eso las dos
 * reglas miran lo mismo: fallo con un motivo que deja la cadena a medias, y un
 * avance escrito, que solo existe si hubo cadena.
 */
const MOTIVOS_REANUDABLES = new Set(['sin-saldo', 'error', 'stalled']);

export function puedeReanudar(
    resource: Pick<LibraryResourceEntity, 'textExtractionStatus' | 'extractionFailureReason' | 'extractionProgress' | 'isSystemSource'>,
): boolean {
    if (resource.isSystemSource) return false;
    if (resource.textExtractionStatus !== 'failed') return false;
    if (!resource.extractionFailureReason || !MOTIVOS_REANUDABLES.has(resource.extractionFailureReason)) return false;
    return (resource.extractionProgress?.totalPaginas ?? 0) > 0;
}
