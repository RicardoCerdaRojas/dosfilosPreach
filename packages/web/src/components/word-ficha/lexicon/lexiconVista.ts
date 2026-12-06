import { lexiconPartText, type LexiconPart } from '@dosfilos/domain';

/** Cuánto texto se ve antes de «Ver la entrada completa»: el encabezado y el primer sentido, más o menos. */
const RESUMEN = 360;
/** Sangría por nivel de sentido (1, 1(a), 1(a)(i)…). */
export const SANGRIA = ['', 'pl-3', 'pl-6', 'pl-9', 'pl-12'] as const;

/** Las partes que entran en el resumen: hasta pasar `RESUMEN` caracteres, al menos una. */
export function partesDelResumen(partes: readonly LexiconPart[]): number {
    let largo = 0;
    for (let i = 0; i < partes.length; i += 1) {
        largo += lexiconPartText(partes[i]!).length;
        if (largo >= RESUMEN) return i + 1;
    }
    return partes.length;
}

/** El LSJ no se copia (CC BY-SA, griego clásico, entradas enormes): se abre en Logeion (D12). */
export const enlaceLogeion = (lema: string) => `https://logeion.uchicago.edu/${encodeURIComponent(lema.normalize('NFC'))}`;
