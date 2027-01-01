import type { Firestore } from 'firebase-admin/firestore';

/**
 * Corta las aplicaciones conectadas de un usuario (`mcp_grants`, packages/mcp)
 * apenas su cuenta se cierra. Desactivar la cuenta de Auth no las toca: sus
 * credenciales son propias y se renuevan solas. Se marcan, no se borran: eso lo
 * hace la purga. Iglesia Fiel recibe «sin permiso» y borra lo copiado (ADR-054).
 */
export async function cortarConexiones(db: Firestore, uid: string): Promise<number> {
    const vivas = (await db.collection('mcp_grants').where('uid', '==', uid).get()).docs.filter(d => !d.data().revocado);
    await Promise.all(vivas.map(d => d.ref.update({ revocado: Date.now() })));
    return vivas.length;
}
