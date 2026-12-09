import { getFunctions } from 'firebase-admin/functions';
import type { CargaDeRango } from './procesarRango';

/**
 * Encola un rango de la cadena de extracción (`extractRangeTask`).
 *
 * Vive aparte de la tarea A PROPÓSITO: quien solo encola (el callable que
 * reanuda) no debe importar el módulo que llama al modelo. Si lo importa, su
 * grafo alcanza la lectura de `GEMINI_API_KEY` y `check-functions-secrets.sh`
 * le exige declarar una credencial que no usa.
 */
const COLA = 'locations/us-central1/functions/extractRangeTask';

export async function encolarRango(carga: CargaDeRango): Promise<void> {
    await getFunctions().taskQueue(COLA).enqueue(carga, { dispatchDeadlineSeconds: 900 });
}
