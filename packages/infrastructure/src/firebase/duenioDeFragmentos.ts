import { getDocs, type Query, type DocumentData, type QueryDocumentSnapshot } from 'firebase/firestore';
import { SYSTEM_SOURCE_OWNER_ID } from '@dosfilos/domain';
import { auth } from '../config/firebase';

/**
 * Quién puede ver qué fragmentos de `document_chunks` desde el cliente.
 *
 * Las reglas dejan LEER lo propio y, de la biblioteca de la plataforma
 * (`__system__`), solo los libros que se pueden citar (`publiclyCitable`,
 * desde el 2026-12-04). Para eso la regla mira el LIBRO de cada fragmento, y
 * Firestore rechaza ENTERA una consulta que no garantice la regla: la consulta
 * de la plataforma tiene que fijar el libro por igualdad (`resourceId == X`),
 * y la de antes, `userId in [uid, '__system__']`, ya no pasa para los libros
 * propios. Por eso lo propio y lo de la plataforma se piden por separado.
 *
 * Con «Entrar como usuario» la sesión es la del usuario y esto sigue
 * valiendo. Los libros «core» de un administrador NO se leen desde acá: van
 * por callables (Admin SDK).
 */
export function uidDeLaSesion(): string {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('No hay sesión: no se pueden leer los fragmentos de la biblioteca');
    return uid;
}

function esPermisoDenegado(error: unknown): boolean {
    return (error as { code?: string } | null)?.code === 'permission-denied';
}

/**
 * Los fragmentos de UN libro que la sesión puede leer. `armar(dueno)` arma la
 * consulta con `userId == dueno` y `resourceId == <el libro>` (más lo que
 * haga falta). Primero lo propio; solo si no hay nada, lo de la plataforma
 * (un libro es de uno o del otro, nunca de los dos). Un libro de la
 * plataforma que no se puede citar, o un libro ajeno, da vacío: la regla
 * rechaza esa consulta y aquí se toma como «nada que leer».
 */
export async function fragmentosDeUnLibro(
    armar: (dueno: string) => Query<DocumentData>,
): Promise<QueryDocumentSnapshot<DocumentData>[]> {
    const propios = await getDocs(armar(uidDeLaSesion()));
    if (!propios.empty) return propios.docs;
    return fragmentosDeLaPlataforma(armar);
}

/**
 * Solo la parte de la plataforma de un libro (cuando ya se sabe que no es
 * propio). Vacío si el libro no se puede citar o no es de la plataforma.
 */
export async function fragmentosDeLaPlataforma(
    armar: (dueno: string) => Query<DocumentData>,
): Promise<QueryDocumentSnapshot<DocumentData>[]> {
    try {
        return (await getDocs(armar(SYSTEM_SOURCE_OWNER_ID))).docs;
    } catch (error) {
        if (esPermisoDenegado(error)) return [];
        throw error;
    }
}
