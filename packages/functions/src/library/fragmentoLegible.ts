import { DUENO_COMPARTIDO } from './bibliotecaCompartida';

/**
 * ¿Puede `uid` leer este fragmento de `document_chunks`? (revisión 2026-12-04)
 *
 * La misma regla que `firestore.rules` aplica a `document_chunks` desde el
 * navegador: lo suyo, lo de la plataforma (`__system__`) y lo de la biblioteca
 * central (`stores`, que ningún usuario puede ponerle a sus libros). El
 * servidor la tiene que aplicar a mano: con el Admin SDK las reglas no corren.
 */
export function fragmentoLegible(fragmento: { userId?: unknown; stores?: unknown }, uid: string): boolean {
    if (fragmento.userId === uid || fragmento.userId === DUENO_COMPARTIDO) return true;
    return Array.isArray(fragmento.stores) && fragmento.stores.length > 0;
}
