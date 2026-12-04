/**
 * El embudo del relanzamiento por cohorte semanal (fase 4 —
 * docs/FASE_RELANZAMIENTO_2026-12.md §7): visita → registro iniciado → alta →
 * prueba → activación → pago.
 *
 * Se CALCULA desde los datos (usuarios, sermones, trabajos, consultas y los
 * hitos de `funnel_events`) en vez de instrumentar cada camino: la activación
 * ocurre en muchos lugares de la app, y lo que importa es si pasó.
 *
 * Activación = la cuenta hizo al menos una de las tres cosas que muestran el
 * método funcionando: publicó un sermón, creó un trabajo exegético o le
 * preguntó a su biblioteca. Se cuenta en cualquier momento, no solo en la
 * semana del alta (con decenas de cuentas, una ventana corta no dice nada).
 *
 * Pago = COBRO real: un `payment_succeeded` que registró el servidor (factura
 * de más de US$0), o una suscripción activa de Stripe ya cobrada. Elegir plan
 * durante la prueba (checkout de US$0, Stripe en `trialing`) todavía no es
 * pago. Las cortesías y el super admin no entran.
 *
 * Visitas y registros iniciados se cuentan por la semana del EVENTO; altas,
 * prueba, activación y pago, por la semana de ALTA (la cohorte).
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { appCheckCallableOptions } from '../config/appCheckOptions';
import { aFecha, derechoEfectivo } from '../billing/derechoEfectivo';

const SEMANA_MS = 7 * 24 * 60 * 60 * 1000;

export interface CuentaDelEmbudo {
    id: string;
    creada: Date | null;
    conPrueba: boolean;
    pagando: boolean;
    excluida: boolean;
}

export interface EventoDelEmbudo {
    nombre: string;
    fecha: Date | null;
    userId: string | null;
    sessionId: string | null;
    /** Lo escribió el servidor (`origen: 'servidor'`): solo así cuenta un pago. */
    delServidor?: boolean;
}

const SESIONES_SIN_ID = new Set(['no-storage', 'ssr']);

export interface Activaciones {
    sermon: ReadonlySet<string>;
    estudio: ReadonlySet<string>;
    consulta: ReadonlySet<string>;
}

export interface SemanaDelEmbudo {
    /** Lunes de la semana, AAAA-MM-DD (UTC). */
    inicio: string;
    visitas: number;
    registrosIniciados: number;
    altas: number;
    conPrueba: number;
    activadas: number;
    activacion: { sermon: number; estudio: number; consulta: number };
    pagaron: number;
}

/** El lunes (UTC) de la semana de `fecha`, como AAAA-MM-DD. */
export function lunesDe(fecha: Date): string {
    const d = new Date(Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate()));
    const dia = (d.getUTCDay() + 6) % 7; // lunes = 0
    d.setUTCDate(d.getUTCDate() - dia);
    return d.toISOString().slice(0, 10);
}

export function armarEmbudo(entrada: {
    cuentas: readonly CuentaDelEmbudo[];
    eventos: readonly EventoDelEmbudo[];
    activaciones: Activaciones;
    ahora: Date;
    semanas: number;
}): { semanas: SemanaDelEmbudo[]; sinFecha: number } {
    const { cuentas, eventos, activaciones, ahora } = entrada;
    const semanas = new Map<string, SemanaDelEmbudo>();
    for (let i = entrada.semanas - 1; i >= 0; i--) {
        const inicio = lunesDe(new Date(ahora.getTime() - i * SEMANA_MS));
        semanas.set(inicio, {
            inicio, visitas: 0, registrosIniciados: 0, altas: 0, conPrueba: 0, activadas: 0,
            activacion: { sermon: 0, estudio: 0, consulta: 0 }, pagaron: 0,
        });
    }

    // Arriba del embudo: sesiones distintas (un visitante que recarga es uno).
    const sesiones = { visitas: new Map<string, Set<string>>(), registros: new Map<string, Set<string>>() };
    const pagaronPorEvento = new Set<string>();
    for (const e of eventos) {
        if (e.nombre === 'payment_succeeded' && e.userId && e.delServidor) pagaronPorEvento.add(e.userId);
        if (!e.fecha) continue;
        const clave = lunesDe(e.fecha);
        const mapa = e.nombre === 'landing_view' ? sesiones.visitas : e.nombre === 'register_started' ? sesiones.registros : null;
        if (!mapa || !semanas.has(clave)) continue;
        const conjunto = mapa.get(clave) ?? new Set<string>();
        // Sin `sessionStorage` el navegador manda un id fijo: no son una sola visita.
        const sesionReal = e.sessionId && !SESIONES_SIN_ID.has(e.sessionId) ? e.sessionId : null;
        conjunto.add(sesionReal ?? `${e.userId ?? 'anon'}-${e.fecha.getTime()}`);
        mapa.set(clave, conjunto);
    }
    for (const [clave, s] of sesiones.visitas) semanas.get(clave)!.visitas = s.size;
    for (const [clave, s] of sesiones.registros) semanas.get(clave)!.registrosIniciados = s.size;

    let sinFecha = 0;
    for (const c of cuentas) {
        if (c.excluida) continue;
        if (!c.creada) { sinFecha++; continue; }
        const semana = semanas.get(lunesDe(c.creada));
        if (!semana) continue;
        semana.altas++;
        if (c.conPrueba) semana.conPrueba++;
        const hizo = { sermon: activaciones.sermon.has(c.id), estudio: activaciones.estudio.has(c.id), consulta: activaciones.consulta.has(c.id) };
        if (hizo.sermon) semana.activacion.sermon++;
        if (hizo.estudio) semana.activacion.estudio++;
        if (hizo.consulta) semana.activacion.consulta++;
        if (hizo.sermon || hizo.estudio || hizo.consulta) semana.activadas++;
        if (c.pagando || pagaronPorEvento.has(c.id)) semana.pagaron++;
    }
    return { semanas: [...semanas.values()], sinFecha };
}

const fecha = (v: unknown): Date | null => (v instanceof Timestamp ? v.toDate() : aFecha(v as never));
const masReciente = (a: Date | null, b: Date | null): Date | null => (!a ? b : !b ? a : a > b ? a : b);

/** Una cuenta que recibió el regalo del relanzamiento (fase 5, `trial.origen = 'regalo'`). */
export interface CuentaRegalada {
    id: string;
    /** Inicio de la prueba regalada: solo cuenta lo que pasó DESPUÉS. */
    inicio: Date;
    ultimoIngreso: Date | null;
    pagando: boolean;
}

export interface RegaloDelEmbudo {
    recibieron: number;
    /** Entraron, o hicieron algo, después del regalo. */
    volvieron: number;
    /** Publicaron un sermón, crearon un trabajo o consultaron su biblioteca después del regalo. */
    activaron: number;
    pagaron: number;
}

/**
 * La fila del regalo: lo que hicieron las cuentas DESPUÉS de recibirlo. La
 * activación de las cohortes cuenta «alguna vez»; aquí no sirve, porque quien
 * recibe el regalo es una cuenta vieja que pudo publicar hace un año.
 */
export function armarRegalo(entrada: {
    cuentas: readonly CuentaRegalada[];
    /** Fechas de activación (sermón publicado, trabajo, consulta) por cuenta. */
    activaciones: ReadonlyMap<string, readonly Date[]>;
    eventos: readonly EventoDelEmbudo[];
}): RegaloDelEmbudo {
    const r: RegaloDelEmbudo = { recibieron: 0, volvieron: 0, activaron: 0, pagaron: 0 };
    for (const c of entrada.cuentas) {
        r.recibieron++;
        const activo = (entrada.activaciones.get(c.id) ?? []).some((d) => d >= c.inicio);
        const entro = !!c.ultimoIngreso && c.ultimoIngreso >= c.inicio;
        if (activo) r.activaron++;
        if (activo || entro) r.volvieron++;
        const pagoDespues = entrada.eventos.some((e) =>
            e.nombre === 'payment_succeeded' && e.delServidor && e.userId === c.id && !!e.fecha && e.fecha >= c.inicio);
        if (c.pagando || pagoDespues) r.pagaron++;
    }
    return r;
}

export const embudoDelRelanzamiento = onCall<{ semanas?: number }>(
    { ...appCheckCallableOptions(), memory: '512MiB', timeoutSeconds: 120 },
    async (request) => {
        if (!request.auth) throw new HttpsError('unauthenticated', 'Sign-in required');
        const db = getFirestore();
        const quien = await db.collection('users').doc(request.auth.uid).get();
        if (quien.get('role') !== 'super_admin') throw new HttpsError('permission-denied', 'Solo el super admin');

        const pedidas = Number(request.data?.semanas);
        const semanas = Number.isFinite(pedidas) ? Math.min(26, Math.max(1, Math.floor(pedidas))) : 12;
        const ahora = new Date();
        const desde = Timestamp.fromDate(new Date(ahora.getTime() - semanas * SEMANA_MS));

        const [usuarios, eventos, sermones, trabajos, consultas] = await Promise.all([
            db.collection('users').select('createdAt', 'trial', 'role', 'subscription', 'analytics.lastLoginAt', 'analytics.lastActivityAt').get(),
            db.collection('funnel_events').where('serverTimestamp', '>=', desde).select('eventName', 'serverTimestamp', 'userId', 'sessionId').get(),
            db.collection('sermons').where('status', '==', 'published').select('userId', 'publishedAt').get(),
            db.collection('exegeticalPapers').select('ownerId', 'createdAt').get(),
            // `creada` y `actualizada`: una pregunta nueva en una consulta vieja también es actividad.
            db.collection('library_consultations').select('userId', 'creada', 'actualizada').get(),
        ]);
        // Cobros de cualquier fecha: un pago viejo también es pago.
        const pagos = await db.collection('funnel_events').where('eventName', '==', 'payment_succeeded').select('eventName', 'userId', 'origen', 'serverTimestamp').get();

        const ids = (snap: FirebaseFirestore.QuerySnapshot, campo: string) =>
            new Set(snap.docs.map((d) => d.get(campo)).filter((v): v is string => typeof v === 'string'));

        const losEventos: EventoDelEmbudo[] = [...eventos.docs, ...pagos.docs].map((e) => ({
            nombre: String(e.get('eventName') ?? ''),
            fecha: fecha(e.get('serverTimestamp')),
            userId: (e.get('userId') as string | null) ?? null,
            sessionId: (e.get('sessionId') as string | null) ?? null,
            delServidor: e.get('origen') === 'servidor',
        }));

        // Fechas de activación por cuenta, para la fila del regalo.
        const fechadas = new Map<string, Date[]>();
        const anotar = (snap: FirebaseFirestore.QuerySnapshot, campo: string, cuando: string) => {
            for (const d of snap.docs) {
                const uid = d.get(campo);
                const f = fecha(d.get(cuando));
                if (typeof uid !== 'string' || !f) continue;
                fechadas.set(uid, [...(fechadas.get(uid) ?? []), f]);
            }
        };
        anotar(sermones, 'userId', 'publishedAt');
        anotar(trabajos, 'ownerId', 'createdAt');
        anotar(consultas, 'userId', 'creada');
        anotar(consultas, 'userId', 'actualizada');
        const regalo = armarRegalo({
            cuentas: usuarios.docs.flatMap((u) => {
                const d = u.data();
                const inicio = fecha(d.trial?.inicio);
                if (d.trial?.origen !== 'regalo' || !inicio || d.role === 'super_admin') return [];
                return [{
                    id: u.id,
                    inicio,
                    // El inicio de sesión solo se anota desde el formulario; con
                    // la sesión guardada, cuenta la última página que vio.
                    ultimoIngreso: masReciente(fecha(d.analytics?.lastLoginAt), fecha(d.analytics?.lastActivityAt)),
                    pagando: derechoEfectivo(d, ahora).situacion === 'pago' && d.subscription?.status === 'active',
                }];
            }),
            activaciones: fechadas,
            eventos: losEventos,
        });

        const resultado = armarEmbudo({
            cuentas: usuarios.docs.map((u) => {
                const d = u.data();
                return {
                    id: u.id,
                    creada: fecha(d.createdAt),
                    conPrueba: !!d.trial?.inicio,
                    // Suscripción vigente y YA cobrada (en `trialing` aún no pagó).
                    pagando: derechoEfectivo(d, ahora).situacion === 'pago' && d.subscription?.status === 'active',
                    excluida: d.role === 'super_admin',
                };
            }),
            eventos: losEventos,
            activaciones: { sermon: ids(sermones, 'userId'), estudio: ids(trabajos, 'ownerId'), consulta: ids(consultas, 'userId') },
            ahora,
            semanas,
        });
        return { ...resultado, regalo, generado: ahora.toISOString() };
    },
);
