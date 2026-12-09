/**
 * El correo al operador cuando el modelo se queda sin saldo: qué libros
 * quedaron en pausa y dónde se recarga.
 *
 * Puro a propósito (sin Firestore ni Resend) para probar el contenido sin
 * levantar nada. Lo usa el disparador `avisarModeloSinSaldo`.
 */

/** Donde se compran créditos de la API (AI Studio → Billing → Buy credits). */
export const URL_RECARGA = 'https://aistudio.google.com/billing';

/**
 * Cuánto espera el disparador antes de listar los libros. El primer libro que
 * ve el error pide el correo ANTES de marcarse en pausa, y las otras lecturas
 * en curso lo ven recién en su llamada siguiente: listar en el acto mostraría
 * una lista vacía o incompleta.
 */
export const ESPERA_ANTES_DE_LISTAR_MS = 2 * 60 * 1000;

/** Tope de libros en el correo; el resto se cuenta pero no se detalla. */
export const MAXIMO_DE_LIBROS_EN_EL_CORREO = 30;

/** Tope de la consulta de libros: si se cuelga, el correo sale sin la lista. */
export const PLAZO_PARA_LISTAR_MS = 30 * 1000;

/**
 * Margen hacia atrás para contar un libro como «de este corte»: el primer
 * libro marca su pausa milisegundos DESPUÉS de pedir el correo, pero un reloj
 * u otra cadena pueden quedar apenas antes.
 */
const MARGEN_DEL_CORTE_MS = 60 * 1000;

export interface LibroEnPausa {
    titulo: string;
    autor: string | null;
    /** Correo del dueño, o su uid si no se encontró el correo. */
    dueno: string;
    /** Páginas ya leídas (fin del último tramo guardado), si hay avance. */
    leidas: number | null;
    totalPaginas: number | null;
    /** Cuándo se marcó la pausa (`extractionAttemptedAt`). */
    pausadoEn: Date | null;
}

/** Los campos del recurso que se leen; todos opcionales porque vienen de Firestore. */
export interface RecursoEnPausa {
    title?: unknown;
    author?: unknown;
    userId?: unknown;
    pdfPageCount?: unknown;
    extractionProgress?: { ultimoRango?: unknown; totalPaginas?: unknown } | null;
    extractionAttemptedAt?: unknown;
}

export function libroEnPausa(recurso: RecursoEnPausa, correoDelDueno: string | null): LibroEnPausa {
    const total = numeroPositivo(recurso.extractionProgress?.totalPaginas) ?? numeroPositivo(recurso.pdfPageCount);
    return {
        titulo: textoNoVacio(recurso.title) ?? '(sin título)',
        autor: textoNoVacio(recurso.author),
        dueno: correoDelDueno ?? textoNoVacio(recurso.userId) ?? '(dueño desconocido)',
        // Una lectura en cola (con avance) se reanuda aunque todavía no haya
        // guardado ningún tramo: arranca del primero. Solo sin avance (la
        // pasada única de un libro corto) no hay nada que continuar.
        leidas: finDelRango(recurso.extractionProgress?.ultimoRango)
            ?? (numeroPositivo(recurso.extractionProgress?.totalPaginas) !== null ? 0 : null),
        totalPaginas: total,
        pausadoEn: fecha(recurso.extractionAttemptedAt),
    };
}

/**
 * El cuerpo ya congelado para ESTE incidente, si lo hay. Se le pasa el
 * documento vivo, no la foto del evento: un reintento reentrega el evento
 * original, anterior al cuerpo guardado.
 */
export function cuerpoCongelado(estado: Record<string, unknown> | undefined, pedidoMs: number): string | null {
    const cuerpo = estado?.avisoCuerpo;
    return typeof cuerpo === 'string' && estado?.avisoCuerpoPara === pedidoMs ? cuerpo : null;
}

/** ¿El incidente vigente en el documento sigue siendo este? Si no, no se congela. */
export function sigueSiendoElIncidente(estado: Record<string, unknown> | undefined, pedidoMs: number): boolean {
    return milisegundos(estado?.avisoPedidoEn) === pedidoMs;
}

function milisegundos(valor: unknown): number | null {
    const v = valor as { toMillis?: () => number } | null | undefined;
    return v && typeof v.toMillis === 'function' ? v.toMillis() : null;
}

/**
 * Los pausados más recientes primero, para que el tope del correo recorte los
 * de cortes viejos y no los de este. Sin fecha van al final.
 */
export function masRecientesPrimero<T extends RecursoEnPausa>(recursos: T[]): T[] {
    const ms = (r: T) => fecha(r.extractionAttemptedAt)?.getTime() ?? -Infinity;
    return [...recursos].sort((a, b) => ms(b) - ms(a));
}

export interface DatosDelAviso {
    origen: string;
    cuando: Date;
    libros: LibroEnPausa[];
    /** Cuántos había en total; puede ser más que `libros.length` si se recortó. */
    totalDeLibros: number;
    /** `null` si no se pudo consultar: el correo sale igual, sin la lista. */
    errorAlListar: string | null;
}

export const ASUNTO_DEL_AVISO = '[DosFilos] El modelo se quedó sin saldo: la plataforma está en pausa';

export function htmlDelAviso(d: DatosDelAviso): string {
    return `
        <p>La API del modelo respondió <strong>«prepayment credits are depleted»</strong>
        (visto por: <code>${escapar(d.origen)}</code>, ${d.cuando.toISOString()}).</p>
        <p>El saldo es de la cuenta entera: mientras dure, la lectura de libros, la exégesis,
        los sermones y los tutores fallan para todos los usuarios.</p>
        <p style="margin:24px 0">
            <a href="${URL_RECARGA}" style="background:#1f2937;color:#ffffff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600">Recargar saldo en AI Studio</a>
        </p>
        <p style="font-size:13px;color:#4b5563">Si el botón no abre: ${URL_RECARGA} → <em>Buy credits</em>.</p>
        ${seccionDeLibros(d)}
        <p>Al recargar, cada dueño ve «Reanudar» en la tarjeta de su libro y continúa desde el
        último tramo leído, sin volver a pagar lo ya hecho. También puedes reanudarlos tú
        entrando como el usuario. Los que no tienen tramos guardados se vuelven a procesar.</p>
        <p>Este aviso no se repite antes de seis horas aunque sigan fallando llamadas.</p>
    `;
}

function seccionDeLibros(d: DatosDelAviso): string {
    const minutos = Math.round(ESPERA_ANTES_DE_LISTAR_MS / 60000);
    if (d.errorAlListar !== null) {
        return `<p><strong>No se pudo armar la lista de libros en pausa</strong> (${escapar(d.errorAlListar)}).
        Búscalos en Firestore: <code>library_resources</code> con
        <code>extractionFailureReason == "sin-saldo"</code>.</p>`;
    }
    if (d.totalDeLibros === 0) {
        return `<p><strong>Ningún libro quedó en pausa</strong> (revisado ${minutos} minutos después del
        primer fallo). Si alguien estaba leyendo un libro en ese momento, su tarjeta mostrará «Reanudar».</p>`;
    }
    const desde = d.cuando.getTime() - MARGEN_DEL_CORTE_MS;
    const deEsteCorte = d.libros.filter((l) => l.pausadoEn !== null && l.pausadoEn.getTime() >= desde);
    const deAntes = d.libros.filter((l) => !deEsteCorte.includes(l));
    const resto = d.totalDeLibros - d.libros.length;
    const titulo = d.totalDeLibros === 1 ? '1 libro en pausa' : `${d.totalDeLibros} libros en pausa`;
    return `
        <p><strong>${titulo}</strong> por falta de saldo (revisado ${minutos} minutos después del
        primer fallo; los que se corten más tarde también quedarán en pausa).</p>
        ${lista('De este corte', deEsteCorte)}
        ${lista('Seguían en pausa de un corte anterior', deAntes)}
        ${resto > 0 ? `<p>…y ${resto} más.</p>` : ''}
    `;
}

function lista(rotulo: string, libros: LibroEnPausa[]): string {
    if (libros.length === 0) return '';
    const filas = libros.map((l) => `
            <li><strong>${escapar(l.titulo)}</strong>${l.autor ? ` — ${escapar(l.autor)}` : ''}<br>
            <span style="color:#4b5563">${escapar(l.dueno)} · ${avance(l)}</span></li>`).join('');
    return `<p>${rotulo} (${libros.length}):</p>
        <ul>${filas}
        </ul>`;
}

function avance(l: LibroEnPausa): string {
    if (l.leidas !== null && l.totalPaginas !== null) return `${l.leidas} de ${l.totalPaginas} páginas leídas`;
    // Sin tramos guardados (un libro corto, leído de una vez) no hay nada que
    // reanudar: al recargar hay que volver a procesarlo.
    const paginas = l.totalPaginas !== null ? `${l.totalPaginas} páginas, ` : '';
    return `${paginas}sin tramos guardados: hay que volver a procesarlo`;
}

/**
 * Clave de idempotencia de Resend: una por incidente. Sirve porque el cuerpo
 * del correo se congela en el primer intento (el disparador lo guarda y los
 * reintentos lo reusan): Resend rechaza una clave repetida con otro cuerpo.
 */
export function claveDelAviso(pedidoMs: number): string {
    return `modelo-sin-saldo-${pedidoMs}`;
}

function finDelRango(valor: unknown): number | null {
    if (typeof valor !== 'string') return null;
    const m = /^(\d+)-(\d+)$/.exec(valor);
    return m ? Number(m[2]) : null;
}

function fecha(valor: unknown): Date | null {
    if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor;
    const v = valor as { toDate?: () => Date } | null | undefined;
    return v && typeof v.toDate === 'function' ? v.toDate() : null;
}

function numeroPositivo(valor: unknown): number | null {
    return typeof valor === 'number' && Number.isFinite(valor) && valor > 0 ? valor : null;
}

function textoNoVacio(valor: unknown): string | null {
    return typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : null;
}

function escapar(texto: string): string {
    return texto.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
