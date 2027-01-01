/** Los alcances que entiende este servidor (diseño §8.1). En A9, solo lectura. */
export const ALCANCES_SOPORTADOS = ['corpus:read'] as const;

/** Vigencias. */
export const VIGENCIA = {
    solicitudMs: 10 * 60 * 1000,
    codigoMs: 5 * 60 * 1000,
    accesoS: 60 * 60,
    refrescoMs: 30 * 24 * 60 * 60 * 1000,
} as const;

/**
 * Las URIs de retorno https que se aceptan: las de Claude. Cualquier https
 * dejaba que un tercero registrara un cliente llamado «Claude» con retorno a
 * su propio dominio y pidiera al usuario aprobarlo («consent phishing»), y
 * convertía /oauth/authorize en un redirector abierto (revisión de A9). Otro
 * cliente se agrega aquí, a conciencia.
 */
export const RETORNOS_HTTPS_PERMITIDOS: ReadonlyArray<string> = [
    'https://claude.ai/api/mcp/auth_callback',
    'https://claude.com/api/mcp/auth_callback',
];

/**
 * Una URI de retorno aceptable: una de las permitidas, o un puerto local para
 * clientes de escritorio (RFC 8252), que no puede recibir un código ajeno.
 */
export function uriDeRetornoValida(uri: unknown): uri is string {
    if (typeof uri !== 'string' || uri.length > 500) return false;
    if (RETORNOS_HTTPS_PERMITIDOS.includes(uri)) return true;
    let u: URL;
    try { u = new URL(uri); } catch { return false; }
    if (u.hash || u.username || u.password) return false;
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]');
}

/**
 * Iglesia Fiel, el único cliente propio (ADR-054): fijo en el código y no por
 * registro dinámico, para que nadie más pueda pedir la lectura de sermones ni
 * presentarse con su nombre. Solo puede pedir ese permiso, y solo él.
 */
export const IGLESIA_FIEL = {
    client_id: 'mcp_iglesiafiel',
    client_name: 'Iglesia Fiel',
    redirect_uris: [
        'https://laiglesiafiel.com/app/preach/conectado',
        'https://www.laiglesiafiel.com/app/preach/conectado',
        'https://iglesiafiel-df68a.web.app/app/preach/conectado',
    ],
};
/** Un nombre de registro dinámico que se haría pasar por el cliente propio. */
export const nombreReservado = (nombre: string): boolean => nombre.normalize('NFKC').toLowerCase().replace(/[^a-z]/g, '').includes('iglesiafiel');
export const ALCANCE_SERMONES = 'sermons:read';

/**
 * Un servidor que renueva puede perder la respuesta. En este margen, el
 * refresco recién usado vale otra vez en lugar de cortar la conexión. Solo para
 * Iglesia Fiel, que guarda sus credenciales en un servidor.
 */
export const MARGEN_DE_REFRESCO_MS = 60 * 1000;

/** Los alcances pedidos, si ese cliente puede pedirlos; sin pedir, lectura del corpus. */
export function alcancesPedidos(scope: unknown, clienteId?: string): string[] | null {
    if (clienteId === IGLESIA_FIEL.client_id) return scope === ALCANCE_SERMONES ? [ALCANCE_SERMONES] : null;
    if (scope === undefined || scope === null || scope === '') return ['corpus:read'];
    if (typeof scope !== 'string') return null;
    const pedidos = [...new Set(scope.split(/\s+/).filter(Boolean))];
    return pedidos.every(a => (ALCANCES_SOPORTADOS as readonly string[]).includes(a)) ? pedidos : null;
}
