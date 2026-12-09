import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { getFirestore } from 'firebase-admin/firestore';
import { enviarCorreo } from '../emails/enviarCorreo';
import { RUTA_ESTADO_DEL_MODELO, MARCADOR_SIN_SALDO } from './estadoDelModelo';
import {
    ASUNTO_DEL_AVISO,
    ESPERA_ANTES_DE_LISTAR_MS,
    MAXIMO_DE_LIBROS_EN_EL_CORREO,
    PLAZO_PARA_LISTAR_MS,
    claveDelAviso,
    cuerpoCongelado,
    htmlDelAviso,
    libroEnPausa,
    masRecientesPrimero,
    rutaDelAvisoCongelado,
    type DatosDelAviso,
    type LibroEnPausa,
    type RecursoEnPausa,
} from './avisoSinSaldo';

const ADMIN_EMAIL = 'rdocerda@gmail.com';

/**
 * Manda al operador el correo de «el modelo se quedó sin saldo», con los
 * libros que quedaron en pausa y el enlace para recargar.
 *
 * Lo dispara `registrarSinSaldo` al escribir un `avisoPedidoEn` nuevo, cosa
 * que hace como mucho una vez cada seis horas. Va en un disparador aparte para
 * que el proxy del asistente y la cola de extracción no tengan que declarar
 * los secretos del correo.
 */
export const avisarModeloSinSaldo = onDocumentWritten(
    {
        document: RUTA_ESTADO_DEL_MODELO,
        region: 'us-central1',
        memory: '256MiB',
        // La espera antes de listar (2 min) más la consulta y el envío.
        timeoutSeconds: 300,
        secrets: ['RESEND_API_KEY', 'CORREO_FIRMA'],
        // Un envío fallido se reintenta: `avisoPedidoEn` ya quedó escrito y,
        // sin reintento, el aviso se perdería por seis horas. La clave de
        // idempotencia evita el correo doble.
        retry: true,
    },
    async (event) => {
        const antes = event.data?.before?.data();
        const despues = event.data?.after?.data();
        const pedido = despues?.avisoPedidoEn?.toMillis?.();
        if (!pedido || pedido === antes?.avisoPedidoEn?.toMillis?.()) return;

        const origen = String(despues?.avisoOrigen ?? 'desconocido');
        const html = await cuerpoDelAviso(pedido, origen);
        try {
            await enviarCorreo({
                para: ADMIN_EMAIL,
                tipo: 'aviso',
                asunto: ASUNTO_DEL_AVISO,
                html,
                idempotencia: claveDelAviso(pedido),
            });
            console.log(`[${MARCADOR_SIN_SALDO}] aviso enviado al operador (origen: ${origen})`);
        } catch (err) {
            console.error(`[${MARCADOR_SIN_SALDO}] no se pudo mandar el aviso`, err);
            throw err;
        }
    },
);

/**
 * El cuerpo del correo, congelado en el primer intento.
 *
 * La lista de libros cambia con el tiempo. Si un envío llega a Resend pero la
 * respuesta se pierde, el reintento armaría otra lista: con la misma clave
 * Resend lo rechazaría, y con otra saldría un segundo correo. Por eso el
 * primer intento guarda el cuerpo y los reintentos lo reusan.
 *
 * Va en un documento POR INCIDENTE (`…/avisos/{pedido}`), no en el documento
 * del estado: así no compite con las escrituras de `registrarSinSaldo` durante
 * el corte, un reintento tardío de un corte viejo no pierde ni pisa el cuerpo
 * de uno nuevo, y escribirlo no vuelve a disparar esta función (escucha solo
 * el documento del estado). Se lee siempre de Firestore: un reintento
 * reentrega el evento original, anterior al cuerpo guardado.
 */
async function cuerpoDelAviso(pedido: number, origen: string): Promise<string> {
    const ref = getFirestore().doc(rutaDelAvisoCongelado(RUTA_ESTADO_DEL_MODELO, pedido));
    const congelado = cuerpoCongelado((await ref.get()).data());
    if (congelado !== null) return congelado;

    await new Promise((r) => setTimeout(r, ESPERA_ANTES_DE_LISTAR_MS));
    const html = htmlDelAviso(await datosDelAviso(origen, new Date(pedido)));
    try {
        // `create`, no `set`: si el mismo evento llegó dos veces (la entrega es
        // «al menos una vez») y la otra invocación congeló primero, se manda
        // SU cuerpo, el mismo que va con la misma clave.
        await ref.create({ cuerpo: html, origen, creadoEn: new Date() });
    } catch (err) {
        if ((err as { code?: unknown })?.code === 6 /* ALREADY_EXISTS */) {
            const ganador = cuerpoCongelado((await ref.get()).data());
            if (ganador !== null) return ganador;
        }
        // Sin congelar, un reintento puede mandar un correo de más; es mejor
        // que no mandarlo.
        console.error(`[${MARCADOR_SIN_SALDO}] no se pudo guardar el cuerpo del aviso`, err);
    }
    return html;
}

/**
 * Los libros en pausa por falta de saldo. Si la consulta falla, el correo sale
 * igual sin la lista: lo urgente es que el operador sepa que hay que recargar.
 */
async function datosDelAviso(origen: string, cuando: Date): Promise<DatosDelAviso> {
    let plazo: NodeJS.Timeout | undefined;
    const vencido = new Promise<never>((_, rechazar) => {
        plazo = setTimeout(() => rechazar(new Error(`la consulta pasó de ${PLAZO_PARA_LISTAR_MS / 1000} s`)), PLAZO_PARA_LISTAR_MS);
    });
    try {
        return await Promise.race([listarLibros(origen, cuando), vencido]);
    } catch (err) {
        console.error(`[${MARCADOR_SIN_SALDO}] no se pudo listar los libros en pausa`, err);
        const motivo = err instanceof Error ? err.message : String(err);
        return { origen, cuando, libros: [], totalDeLibros: 0, errorAlListar: motivo.slice(0, 200) };
    } finally {
        clearTimeout(plazo);
    }
}

async function listarLibros(origen: string, cuando: Date): Promise<DatosDelAviso> {
    const db = getFirestore();
    const snap = await db.collection('library_resources')
        .where('textExtractionStatus', '==', 'failed')
        .where('extractionFailureReason', '==', 'sin-saldo')
        .get();
    const recursos = masRecientesPrimero(snap.docs.map((d) => d.data() as RecursoEnPausa)).slice(0, MAXIMO_DE_LIBROS_EN_EL_CORREO);
    const uids = [...new Set(recursos.map((r) => r.userId).filter((u): u is string => typeof u === 'string' && u !== ''))];
    const usuarios = uids.length > 0 ? await db.getAll(...uids.map((u) => db.collection('users').doc(u))) : [];
    const correos = new Map(usuarios.map((u) => [u.id, typeof u.get('email') === 'string' ? u.get('email') as string : null]));
    const libros: LibroEnPausa[] = recursos.map((r) =>
        libroEnPausa(r, typeof r.userId === 'string' ? correos.get(r.userId) ?? null : null));
    return { origen, cuando, libros, totalDeLibros: snap.size, errorAlListar: null };
}
