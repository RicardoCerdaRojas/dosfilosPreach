/**
 * Cuándo toca cada correo del ciclo de la prueba (relanzamiento, fase 3 —
 * docs/FASE_RELANZAMIENTO_2026-12.md §6). Puro: sin Firestore ni reloj.
 *
 * Días 2, 5, 7 y 10 cuentan desde el INICIO de la prueba (`trial.inicio`); 23, 29
 * y 30 desde el FIN (`trial.fin`). Salen a las 9:00 en la zona del pastor, y
 * el del día 30 cuando la prueba ya terminó, nunca de noche.
 *
 * Una VENTANA de 36 horas: si la tarea no corrió (o se desplegó tarde), el
 * correo sale en la corrida siguiente; pasada la ventana, no sale. Así un
 * despliegue no le manda a nadie tres correos atrasados juntos.
 */

export type ClaveDelCiclo = 'dia2' | 'dia5' | 'dia7' | 'dia10' | 'faltan7' | 'manana' | 'esencial';

export const CLAVES_DEL_CICLO: readonly ClaveDelCiclo[] = ['dia2', 'dia5', 'dia7', 'dia10', 'faltan7', 'manana', 'esencial'];

/** Si el pastor no tiene zona guardada: UTC−5, el medio de América Latina. */
export const ZONA_POR_DEFECTO = 'America/Bogota';

export const HORA_DE_ENVIO = 9;
/** Hasta qué hora local se manda el del día 30; más tarde, a la mañana siguiente. */
const HORA_LIMITE = 20;
export const VENTANA_MS = 36 * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;

export function zonaValida(zona: unknown): string {
    if (typeof zona !== 'string' || zona.length === 0 || zona.length > 64) return ZONA_POR_DEFECTO;
    try {
        new Intl.DateTimeFormat('en-US', { timeZone: zona });
        return zona;
    } catch {
        return ZONA_POR_DEFECTO;
    }
}

interface PartesLocales { y: number; m: number; d: number; h: number; min: number }

export function partesLocales(instante: Date, zona: string): PartesLocales {
    const f = new Intl.DateTimeFormat('en-US', {
        timeZone: zona, hourCycle: 'h23',
        year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
    });
    const p = Object.fromEntries(f.formatToParts(instante).map((x) => [x.type, x.value]));
    return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour) % 24, min: Number(p.minute) };
}

/** El instante en que en `zona` son las `hora`:00 del día y/m/d (el día puede desbordar: lo normaliza UTC). */
export function instanteLocal(y: number, m: number, d: number, hora: number, zona: string): Date {
    const supuesto = Date.UTC(y, m - 1, d, hora);
    const desfase = (t: number) => {
        const p = partesLocales(new Date(t), zona);
        return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - t;
    };
    let t = supuesto - desfase(supuesto);
    // Un segundo paso corrige el cruce de un cambio de horario.
    t = supuesto - desfase(t);
    return new Date(t);
}

/** Las 9:00 locales del día que cae `dias` después de la fecha local de `base`. */
function nueveDe(base: Date, dias: number, zona: string): Date {
    const p = partesLocales(base, zona);
    return instanteLocal(p.y, p.m, p.d + dias, HORA_DE_ENVIO, zona);
}

export function vencimientos(inicio: Date, fin: Date, zona: string): Record<ClaveDelCiclo, Date> {
    const pf = partesLocales(fin, zona);
    const esencial = pf.h >= HORA_DE_ENVIO && pf.h < HORA_LIMITE
        ? fin
        : pf.h < HORA_DE_ENVIO ? nueveDe(fin, 0, zona) : nueveDe(fin, 1, zona);
    return {
        dia2: nueveDe(inicio, 2, zona),
        dia5: nueveDe(inicio, 5, zona),
        dia7: nueveDe(inicio, 7, zona),
        dia10: nueveDe(inicio, 10, zona),
        faltan7: nueveDe(fin, -7, zona),
        manana: nueveDe(fin, -1, zona),
        esencial,
    };
}

/** Situación de la cuenta según `derechoEfectivo` (sin importar el módulo de billing). */
export type SituacionParaElCiclo = 'admin' | 'prueba' | 'pago' | 'cortesia' | 'esencial';

export interface CuentaEnElCiclo {
    inicio: Date;
    fin: Date;
    /** `trial.origen`: 'alta' (registro) u otro (regalo, panel). */
    origen: string | null;
    zona: string;
    situacion: SituacionParaElCiclo;
    /** Claves completas ya reclamadas (`claveCompleta`). */
    enviados: ReadonlySet<string>;
}

/**
 * Una prueba nueva (un regalo después de vencer) vuelve a mandar su 23/29/30:
 * la clave lleva la fecha de inicio de ESA prueba.
 */
export function claveCompleta(clave: ClaveDelCiclo, inicio: Date): string {
    return `${clave}_${inicio.toISOString().slice(0, 10)}`;
}

/** ¿La situación de hoy permite este correo? */
function corresponde(clave: ClaveDelCiclo, c: CuentaEnElCiclo): boolean {
    switch (clave) {
        case 'dia2':
        case 'dia5':
        case 'dia7':
        case 'dia10':
            // La serie de bienvenida, solo para quien se registró: el regalo
            // de la fase 5 trae su propio anuncio.
            return c.origen === 'alta' && (c.situacion === 'prueba' || c.situacion === 'pago');
        case 'faltan7':
        case 'manana':
            // Quien ya pagó (Stripe en `trialing`) no recibe «elige plan».
            return c.situacion === 'prueba';
        case 'esencial':
            return c.situacion === 'esencial';
    }
}

/** Los avisos de la cuenta van antes que las novedades cuando se cruzan. */
export const ES_AVISO: Readonly<Record<ClaveDelCiclo, boolean>> = {
    dia2: false, dia5: false, dia7: false, dia10: false, faltan7: true, manana: true, esencial: true,
};

/**
 * Los correos que tocan AHORA: primero los avisos, después las novedades. El
 * que llama manda UNO por corrida y descarta las novedades que se cruzaron con
 * él (en una prueba corta, el día 2 y «mañana termina» pueden coincidir).
 * Con la prueba ya terminada solo cabe el del día 30: «mañana termina» enviado
 * tarde sería falso. El día 10 además pide que no haya hecho un estudio (lo
 * revisa el que llama).
 */
export function correosDebidos(c: CuentaEnElCiclo, ahora: Date): ClaveDelCiclo[] {
    if (!(c.inicio < c.fin)) return [];
    const v = vencimientos(c.inicio, c.fin, c.zona);
    const t = ahora.getTime();
    const terminada = t >= c.fin.getTime();
    const orden = [...CLAVES_DEL_CICLO].sort((a, b) => Number(ES_AVISO[b]) - Number(ES_AVISO[a]));
    return orden.filter((clave) => {
        if (terminada && clave !== 'esencial') return false;
        const vence = v[clave].getTime();
        if (t < vence || t >= vence + VENTANA_MS) return false;
        // Una prueba corta (dada desde el panel) puede poner el día 10 después
        // del fin: lo de la bienvenida solo vale con la prueba viva.
        if (!ES_AVISO[clave] && vence >= c.fin.getTime()) return false;
        if ((clave === 'faltan7' || clave === 'manana') && (vence >= c.fin.getTime() || vence < c.inicio.getTime() + DIA_MS)) return false;
        if (c.enviados.has(claveCompleta(clave, c.inicio))) return false;
        return corresponde(clave, c);
    });
}

/** Máxima distancia entre las 9:00 de UTC y las 9:00 de cualquier zona (UTC−12 a UTC+14). */
const MARGEN_DE_ZONA_MS = 14 * 60 * 60 * 1000;

/**
 * Filtro barato, sin leer nada más: ¿puede tocarle algún correo a esta prueba
 * en esta hora, en cualquier zona? La tarea horaria solo lee las
 * subcolecciones (zona, reclamos) de quien sí; con la campaña, recorrer a
 * todos cada hora dejaba la corrida sin tiempo.
 */
export function cercaDeUnCorreo(inicio: Date, fin: Date, ahora: Date): boolean {
    if (!(inicio < fin)) return false;
    const v = vencimientos(inicio, fin, 'UTC');
    const t = ahora.getTime();
    return Object.values(v).some((d) => {
        const x = d.getTime();
        return t >= x - MARGEN_DE_ZONA_MS && t < x + VENTANA_MS + MARGEN_DE_ZONA_MS;
    });
}
