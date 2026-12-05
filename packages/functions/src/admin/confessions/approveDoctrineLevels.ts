import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { writeAuditLog } from '../auditLog';
import { appCheckCallableOptions } from '../../config/appCheckOptions';

/**
 * Un solo lote atómico de Firestore (500 escrituras): o se aprueban todas o
 * ninguna. La confesión más larga (Catecismo Mayor) tiene 196 secciones.
 */
export const MAX_SECCIONES = 500;

const NIVELES = new Set(['core', 'distinctive', 'open-evangelical']);

export interface SeccionVista {
    sectionId: string;
    /** El nivel que el fundador tenía en pantalla al aprobar. */
    doctrineLevel: string;
}

interface PedidoDeAprobacion {
    confessionId?: unknown;
    sections?: unknown;
}

/** Id de documento de Firestore usable tal cual (sin rutas ni nombres reservados). */
function idSimple(id: unknown): id is string {
    return typeof id === 'string'
        && id.length > 0
        && id.length <= 200
        && !id.includes('/')
        && id !== '.'
        && id !== '..'
        && !/^__.*__$/.test(id);
}

/**
 * Misma regla que `esAprobable` del dominio (tiene nivel válido y aún no está
 * revisada), más una condición: el nivel guardado tiene que ser el que el
 * fundador vio. Si otro proceso (un re-etiquetado, otra pestaña) lo cambió
 * entre medio, esa sección no se aprueba. Se repite aquí porque las funciones
 * no importan el dominio fuera de las pruebas.
 */
export function aprobables(
    vistas: readonly SeccionVista[],
    guardadas: ReadonlyMap<string, Record<string, unknown> | undefined>,
): string[] {
    return vistas
        .filter(({ sectionId, doctrineLevel }) => {
            const d = guardadas.get(sectionId);
            return !!d
                && NIVELES.has(d.doctrineLevel as string)
                && d.doctrineLevel === doctrineLevel
                && d.reviewStatus !== 'reviewed';
        })
        .map((v) => v.sectionId);
}

export function validarPedido(data: PedidoDeAprobacion | undefined): { confessionId: string; sections: SeccionVista[] } {
    const { confessionId, sections } = data ?? {};
    if (!idSimple(confessionId)) {
        throw new HttpsError('invalid-argument', 'confessionId must be a plain id');
    }
    if (!Array.isArray(sections) || sections.length === 0) {
        throw new HttpsError('invalid-argument', 'sections must be a non-empty array');
    }
    if (sections.length > MAX_SECCIONES) {
        throw new HttpsError('invalid-argument', `At most ${MAX_SECCIONES} sections per call`);
    }
    const porId = new Map<string, SeccionVista>();
    for (const s of sections as Array<Partial<SeccionVista> | null>) {
        if (!s || !idSimple(s.sectionId) || typeof s.doctrineLevel !== 'string' || !NIVELES.has(s.doctrineLevel)) {
            throw new HttpsError('invalid-argument', 'each section needs a plain sectionId and a valid doctrineLevel');
        }
        porId.set(s.sectionId, { sectionId: s.sectionId, doctrineLevel: s.doctrineLevel });
    }
    return { confessionId, sections: [...porId.values()] };
}

/**
 * Cloud Function: aprueba en lote los niveles doctrinales propuestos.
 *
 * El panel manda las secciones que el fundador tiene a la vista (con el
 * filtro puesto) y el nivel que vio en cada una, no un criterio: se aprueba
 * exactamente lo que vio. Solo se marcan las que siguen con ese nivel y no
 * estaban revisadas; el nivel no se toca. Un solo lote atómico y una sola
 * entrada de auditoría con la lista.
 */
export const approveConfessionDoctrineLevels = onCall(
    appCheckCallableOptions(),
    async (request) => {
        if (!request.auth) {
            throw new HttpsError('unauthenticated', 'User must be authenticated');
        }

        const db = admin.firestore();
        const callerUid = request.auth.uid;

        const callerDoc = await db.collection('users').doc(callerUid).get();
        if (!callerDoc.exists || callerDoc.data()?.role !== 'super_admin') {
            throw new HttpsError('permission-denied', 'Only super admins can approve doctrine levels');
        }

        const { confessionId, sections } = validarPedido(request.data as PedidoDeAprobacion | undefined);
        const secciones = db.collection('confessions').doc(confessionId).collection('sections');
        const snaps = await db.getAll(...sections.map((s) => secciones.doc(s.sectionId)));
        const guardadas = new Map(snaps.map((s) => [s.id, s.exists ? s.data() : undefined] as const));
        const ids = aprobables(sections, guardadas);

        if (ids.length > 0) {
            const batch = db.batch();
            for (const id of ids) {
                batch.update(secciones.doc(id), {
                    reviewStatus: 'reviewed',
                    updatedAt: FieldValue.serverTimestamp(),
                });
            }
            await batch.commit();
        }

        writeAuditLog({
            actorUid: callerUid,
            actorEmail: callerDoc.data()?.email,
            action: 'core_library.approve_doctrine_levels',
            details: { confessionId, approved: ids.length, sectionIds: ids },
        });

        return { success: true, approved: ids.length, skipped: sections.length - ids.length };
    },
);
