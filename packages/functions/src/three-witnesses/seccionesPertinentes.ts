import type { Firestore } from 'firebase-admin/firestore';
import { CONFESSION_CATALOG } from '../admin/confessions/catalog';
import {
    CONFESIONES_DE_LA_VALIDACION,
    idDeSeccion,
    idDelLibro,
    referenciaDelEncabezado,
} from '../admin/confessions/librosDeLaPlataforma';
import { DUENO_COMPARTIDO } from '../library/bibliotecaCompartida';
import type { TraditionSection } from './prompts';

/**
 * Qué secciones confesionales lee el Testigo 3 para un sermón (2026-12-05).
 *
 * Antes leía las primeras 80 secciones centrales o distintivas de TODAS las
 * confesiones en el orden del índice. Con 17 secciones (los credos) entraban
 * todas; con las 1.258 de la fase 2 entraban el Credo Apostólico, el Atanasiano,
 * Augsburgo y parte de Keach, y quedaban fuera el Niceno, Calcedonia,
 * Westminster, Heidelberg y la 1689 [medido en producción].
 *
 * Ahora: los credos ecuménicos entran siempre (son 17, todas centrales) y, de
 * cada confesión que es libro de la plataforma, sus secciones más cercanas a lo
 * que afirma el sermón, buscadas con los vectores de ese libro. Así habla cada
 * tradición (el modelo es «todas o ninguna», ADR-010) y lo que habla viene al
 * caso. Si la búsqueda falla, quedan los credos: el piso de antes de la fase 2.
 */

/** Cambia con la selección: los resultados guardados con la anterior no sirven. */
export const SELECCION_VERSION = 's3';

export const CREDOS = ['apostles-creed', 'nicene-creed', 'athanasian-creed', 'definition-of-chalcedon'] as const;

/** Secciones por confesión. 13 confesiones × 5 + 17 de los credos = 82, bajo el tope. */
export const POR_CONFESION = 5;

/** Cuántas secciones lee el Testigo 3. Una prueba ata que quepan todas. */
export const TOPE_DE_SECCIONES = 85;

/** Fragmentos pedidos por confesión: un artículo largo ocupa varios, y la portada uno. */
const FRAGMENTOS_POR_CONFESION = POR_CONFESION * 3;

const NIVELES_QUE_CUENTAN = new Set(['core', 'distinctive']);

/** Del fragmento a la sección, en el orden de cercanía y sin repetir. Exportada para las pruebas. */
export function referenciasCercanas(
    encabezados: ReadonlyArray<string | null | undefined>,
    confessionId: string,
    cuantas: number = POR_CONFESION,
): string[] {
    const entrada = CONFESSION_CATALOG.find((c) => c.id === confessionId);
    if (!entrada) return [];
    const refs: string[] = [];
    for (const e of encabezados) {
        const ref = e ? referenciaDelEncabezado(e, entrada) : null;
        if (ref && !refs.includes(ref)) refs.push(ref);
        if (refs.length >= cuantas) break;
    }
    return refs;
}

/** Los credos primero, después cada confesión; sin repetir y con tope. Exportada para las pruebas. */
export function combinar(credos: TraditionSection[], pertinentes: TraditionSection[], tope: number): TraditionSection[] {
    const vistas = new Set<string>();
    const salida: TraditionSection[] = [];
    for (const s of [...credos, ...pertinentes]) {
        const clave = `${s.tradition}::${s.sectionReference}`;
        if (vistas.has(clave) || !NIVELES_QUE_CUENTAN.has(s.doctrineLevel)) continue;
        vistas.add(clave);
        salida.push(s);
        if (salida.length >= tope) break;
    }
    return salida;
}

export interface Dependencias {
    db: Firestore;
    /** El vector de la consulta; si falla, la selección queda en los credos. */
    vectorDe: (texto: string) => Promise<number[]>;
}

/** Sin nivel asignado (aún sin etiquetar, o falló el etiquetado) no entra: nadie le dio peso. */
function aSeccion(etiqueta: string, data: FirebaseFirestore.DocumentData, id: string): TraditionSection | null {
    if (!NIVELES_QUE_CUENTAN.has(data.doctrineLevel)) return null;
    return {
        tradition: etiqueta,
        sectionReference: String(data.sectionReference ?? id),
        doctrineLevel: data.doctrineLevel as TraditionSection['doctrineLevel'],
        text: String(data.text ?? '').slice(0, 600),
    };
}

const conNivel = (s: TraditionSection | null): s is TraditionSection => s !== null;

export async function seccionesPertinentes(
    { db, vectorDe }: Dependencias,
    consulta: string,
    tope: number,
    opciones: { soloCredos?: boolean } = {},
): Promise<TraditionSection[]> {
    // Etiqueta de cada confesión (catálogo chico, una lectura).
    const etiquetas = new Map<string, string>();
    try {
        (await db.collection('confessions').get()).forEach((d) => {
            const data = d.data();
            etiquetas.set(d.id, String(data.shortTitle ?? data.tradition ?? d.id));
        });
    } catch (err) {
        console.warn('[seccionesPertinentes] no se pudo leer el catálogo', err);
    }
    const etiqueta = (id: string) => etiquetas.get(id) ?? id;

    const credos = (await Promise.all(CREDOS.map(async (id) => {
        try {
            const snap = await db.collection('confessions').doc(id).collection('sections').get();
            return snap.docs
                .map((d) => ({ orden: Number(d.get('order') ?? 0), s: aSeccion(etiqueta(id), d.data(), d.id) }))
                .sort((a, b) => a.orden - b.orden)
                .map((x) => x.s)
                .filter(conNivel);
        } catch (err) {
            console.warn(`[seccionesPertinentes] credo ${id} sin leer`, err);
            return [];
        }
    }))).flat();

    // El modo rápido (`inline-core`) solo mira lo central: le bastan los credos
    // y no espera las búsquedas.
    if (opciones.soloCredos) return combinar(credos, [], tope);

    let vector: number[];
    try {
        vector = await vectorDe(consulta);
    } catch (err) {
        console.warn('[seccionesPertinentes] sin vector de la consulta; quedan los credos', err instanceof Error ? err.message.slice(0, 200) : err);
        return combinar(credos, [], tope);
    }

    const porConfesion = await Promise.all(CONFESIONES_DE_LA_VALIDACION.map(async (id) => {
        try {
            const snap = await db.collection('document_chunks')
                .where('resourceId', '==', idDelLibro(id))
                .where('userId', '==', DUENO_COMPARTIDO)
                .findNearest({
                    vectorField: 'embedding',
                    queryVector: vector,
                    limit: FRAGMENTOS_POR_CONFESION,
                    distanceMeasure: 'COSINE',
                })
                .get();
            // El doble de candidatas: si alguna está sin nivel, entra la siguiente.
            const refs = referenciasCercanas(snap.docs.map((d) => d.get('metadata')?.section as string | undefined), id, POR_CONFESION * 2);
            if (!refs.length) return [];
            const secciones = db.collection('confessions').doc(id).collection('sections');
            const docs = await db.getAll(...refs.map((r) => secciones.doc(idDeSeccion(r))));
            return docs.filter((d) => d.exists).map((d) => aSeccion(etiqueta(id), d.data()!, d.id)).filter(conNivel).slice(0, POR_CONFESION);
        } catch (err) {
            console.warn(`[seccionesPertinentes] ${id} sin buscar`, err instanceof Error ? err.message.slice(0, 200) : err);
            return [];
        }
    }));

    return combinar(credos, porConfesion.flat(), tope);
}
