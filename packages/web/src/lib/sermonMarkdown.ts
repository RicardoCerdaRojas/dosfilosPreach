import rehypeRaw from 'rehype-raw';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';

/**
 * Cómo se lee el markdown de un SERMÓN en la web: una sola lista, para el
 * detalle, las vistas previas y el púlpito web.
 *
 * `remark-breaks` aplica `LINE_BREAK_RULE` (dominio): un salto que el pastor
 * puso dentro de un párrafo se ve como salto. El markdown estándar lo lee
 * como espacio, y así se pegaba «A nivel institucional Hace muchos años…».
 * Es la misma regla del atril y de Word/PDF; la prueba con los casos
 * compartidos (`LINE_BREAK_FIXTURES`) ata a los tres.
 */
export const SERMON_REMARK_PLUGINS = [remarkGfm, remarkBreaks];

/*
 * EL HTML DENTRO DEL SERMÓN. El contenido trae HTML escrito por el editor
 * (`<br>`, `<sup>`, `<u>`, listas; medido en producción el 2026-11-30: 115
 * sermones, ninguna etiqueta con atributos) y `rehype-raw` lo convierte en
 * nodos reales. Sin filtro, un `<iframe srcdoc>` o un `onerror=` en el texto
 * se ejecutaría en la sesión de quien lo abre. Este paso corre DESPUÉS de
 * `rehype-raw` y deja solo una lista blanca:
 *  - etiquetas peligrosas: se quitan con todo su contenido;
 *  - etiquetas desconocidas: se quitan dejando su texto;
 *  - atributos: solo los de la lista, `data-*` y `aria-*`; enlaces sin
 *    `javascript:`, `vbscript:` ni `data:`; clases e ids solo de lista blanca;
 *  - sin imágenes: el contenido medido no las usa, y una imagen externa le
 *    daría al autor la IP de cada visitante del enlace público.
 */
type HastNode = { type: string; tagName?: string; properties?: Record<string, unknown>; children?: HastNode[] };

const ETIQUETAS_PERMITIDAS = new Set([
    'a', 'p', 'br', 'hr', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'ins', 'sup', 'sub', 'mark', 'small', 'abbr', 'cite', 'q',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'kbd',
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'span', 'div', 'section', 'input',
    'dl', 'dt', 'dd', 'figure', 'figcaption',
]);

const ETIQUETAS_CON_CONTENIDO_PELIGROSO = new Set([
    'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'form', 'textarea', 'select',
    'button', 'link', 'meta', 'base', 'svg', 'math', 'template', 'noscript', 'title', 'head', 'video', 'audio',
    'source', 'track', 'canvas', 'portal', 'option',
]);

const ATRIBUTOS_PERMITIDOS = new Set([
    'href', 'title', 'alt', 'colSpan', 'rowSpan', 'align', 'start', 'reversed',
    'lang', 'dir', 'type', 'checked', 'disabled',
]);

/*
 * Clases: solo las que pone la app o remark-gfm. Una clase libre deja usar el
 * CSS de la app: `fixed inset-0 z-50` tapaba la página pública con un enlace
 * del autor (revisión adversarial, 2026-11-30). Ninguna de estas posiciona.
 */
const CLASE_PERMITIDA = new RegExp(
    '^(?:language-[\\w-]+|contains-task-list|task-list-item|footnotes|sr-only'
    // `<mark>` de resaltados viejos con clases (antes de la fase 5.4; hoy las marcas usan data-*).
    + '|bg-transparent|border-b-2|border-primary|cursor-pointer|hover:opacity-80|transition-opacity|rounded|px-0\\.5'
    + '|(?:dark:)?bg-(?:yellow|green|pink|blue)-(?:200|900/40))$',
);

/** Ids solo con el prefijo que ya usa remark para las notas al pie: no pisan ids de la app. */
const ID_PERMITIDO = /^user-content-/;

const ESQUEMA_PELIGROSO = /^(?:javascript|vbscript|data):/i;

function urlSegura(valor: unknown): boolean {
    // El navegador ignora espacios y caracteres de control al leer el esquema.
    // eslint-disable-next-line no-control-regex
    return !ESQUEMA_PELIGROSO.test(String(valor).replace(/[\u0000- \u007f-\u009f]/g, ''));
}

function limpiarAtributos(tag: string, props: Record<string, unknown> = {}): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(props)) {
        if (k === 'className') {
            const clases = (Array.isArray(v) ? v : String(v).split(/\s+/)).map(String).filter((c) => CLASE_PERMITIDA.test(c));
            if (clases.length) out.className = clases;
            continue;
        }
        if (k === 'id') {
            if (ID_PERMITIDO.test(String(v))) out.id = v;
            continue;
        }
        const permitido = ATRIBUTOS_PERMITIDOS.has(k) || /^(?:data|aria)[A-Z]/.test(k);
        if (!permitido) continue;
        if (k === 'href' && !urlSegura(v)) continue;
        out[k] = v;
    }
    // La única entrada que se deja es la casilla de las listas de tareas, y quieta.
    if (tag === 'input') {
        if (out.type !== 'checkbox') return { type: 'checkbox', disabled: true };
        out.disabled = true;
    }
    return out;
}

function limpiarHijos(children: HastNode[] = []): HastNode[] {
    const out: HastNode[] = [];
    for (const n of children) {
        if (n.type === 'comment' || n.type === 'doctype') continue;
        if (n.type === 'raw') continue; // HTML que `rehype-raw` no convirtió: no se dibuja.
        if (n.type !== 'element') {
            out.push(n);
            continue;
        }
        const tag = (n.tagName ?? '').toLowerCase();
        if (ETIQUETAS_CON_CONTENIDO_PELIGROSO.has(tag)) continue;
        const hijos = limpiarHijos(n.children);
        if (!ETIQUETAS_PERMITIDAS.has(tag)) {
            out.push(...hijos);
            continue;
        }
        out.push({ ...n, properties: limpiarAtributos(tag, n.properties), children: hijos });
    }
    return out;
}

/** Plugin de rehype: deja el árbol solo con la lista blanca. */
export function rehypeSermonSafe() {
    return (tree: HastNode) => {
        tree.children = limpiarHijos(tree.children);
    };
}

/** El HTML del sermón se convierte y después se limpia; siempre juntos. */
export const SERMON_REHYPE_PLUGINS = [rehypeRaw, rehypeSermonSafe];
