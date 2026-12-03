import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { idDePreferencias } from './firmaDeCorreo';

/**
 * Qué acepta recibir una dirección (fase 3). Dos tipos:
 *   - avisos de SU cuenta o de algo que pidió (verificación, pago, fin de la
 *     prueba, el manual que bajó): siempre se envían;
 *   - novedades y consejos (la serie de la prueba, la del manual) y los
 *     recursos que alguien le comparte: se pueden desactivar desde el enlace
 *     del pie o con la baja de un clic.
 *
 * `preferenciasDeCorreo/{HMAC(dirección)}` (`idDePreferencias`). Sin documento
 * = las acepta.
 * Solo el servidor lee y escribe (reglas: cerrado al cliente).
 */
export const COLECCION_DE_PREFERENCIAS = 'preferenciasDeCorreo';

export type OrigenDelCambio = 'pagina' | 'un-clic';

export interface PreferenciasDeCorreo {
    novedades: boolean;
}

const ref = (id: string) => admin.firestore().collection(COLECCION_DE_PREFERENCIAS).doc(id);

/** Por id (el que autoriza el enlace firmado). */
export async function leerPreferenciasPorId(id: string): Promise<PreferenciasDeCorreo> {
    const snap = await ref(id).get();
    return { novedades: snap.get('novedades') !== false };
}

export async function guardarPreferencias(id: string, p: PreferenciasDeCorreo, origen: OrigenDelCambio): Promise<void> {
    await ref(id).set({ novedades: p.novedades, origen, actualizado: FieldValue.serverTimestamp() }, { merge: true });
}

/** Por dirección (al enviar). Sin el secreto no hay id: lanza. */
export async function leerPreferencias(correo: string): Promise<PreferenciasDeCorreo> {
    const id = idDePreferencias(correo);
    if (!id) throw new Error('Sin CORREO_FIRMA no se pueden leer las preferencias.');
    return leerPreferenciasPorId(id);
}
