/**
 * Los niveles de título de un sermón, en el formato de Preach: `##` es un
 * movimiento (sección del púlpito, menú «Secciones») y `###` o más hondo, un
 * subtítulo dentro del movimiento. El asistente escribe así; un markdown
 * pegado a mano puede traer `#` (medido en producción, 2026-12-06: 5 de 217
 * sermones, todos creados en blanco).
 *
 * Regla (D1 de la corrección de títulos, aprobada por el fundador; el caso
 * sin `##` se sumó el 2026-12-13):
 *   1. Con `##` y sin ningún `#`, el texto no se toca (los sermones del
 *      asistente). Sin títulos, tampoco. Un sermón SIN `#` NI `##` pero con
 *      títulos más hondos sí pasa por la regla 3: el escrito en blanco que
 *      empieza en `### Introducción` (medido en producción, 2026-12-13: 15 de
 *      137 sermones con contenido, entre ellos la serie de Esdras) quedaba
 *      entero como un solo movimiento en el púlpito.
 *   2. Un solo `#` que es la primera línea con texto: es el título repetido;
 *      se quita (como `stripSermonHeader` en el paso de Facultad).
 *   3. Si no, el nivel de movimiento es el más alto que se repite al menos dos
 *      veces (si ninguno se repite, el más alto que haya). Ese nivel y los más
 *      altos pasan a `##`; los más bajos bajan en la misma medida, desde `###`.
 * No toca lo que va dentro de un bloque de código (```), ni el texto: solo
 * las líneas de título (con su fin de línea, también CRLF).
 */

// ATX: hasta 3 espacios delante; la secuencia de cierre («# Título #») no es texto.
const TITULO_RE = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
// Cerco de código (CommonMark): 3+ ``` o ~~~; el de ``` no lleva ` en la info.
const CERCO_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

interface Linea {
    texto: string;
    nivel: number | null;
    titulo: string;
    /** El `\r` de un fin de línea CRLF: se devuelve igual. */
    cr: string;
}

function leer(markdown: string): Linea[] {
    let cerco: string | null = null;
    return markdown.split('\n').map((crudo) => {
        const cr = crudo.endsWith('\r') ? '\r' : '';
        const texto = cr ? crudo.slice(0, -1) : crudo;
        const nada = { texto: crudo, nivel: null, titulo: '', cr };
        const f = CERCO_RE.exec(texto);
        if (cerco) {
            // Cierra solo el mismo carácter, al menos igual de largo, sin info.
            if (f && f[1]![0] === cerco[0] && f[1]!.length >= cerco.length && !f[2]!.trim()) cerco = null;
            return nada;
        }
        if (f && !(f[1]![0] === '`' && f[2]!.includes('`'))) {
            cerco = f[1]!;
            return nada;
        }
        const m = TITULO_RE.exec(texto);
        return m && m[2]!.trim() ? { texto: crudo, nivel: m[1]!.length, titulo: m[2]!.trim(), cr } : nada;
    });
}

export function normalizeSermonHeadings(markdown: string): string {
    if (!markdown) return markdown;
    let lineas = leer(markdown);
    const hay = (nivel: number) => lineas.some((l) => l.nivel === nivel);
    if (!hay(1) && hay(2)) return markdown;

    // 2. El título repetido arriba: se quita y lo demás sigue la regla 3
    // («# Título» y después solo `###` también tiene movimientos).
    const primera = lineas.findIndex((l) => l.texto.trim());
    const h1 = lineas.filter((l) => l.nivel === 1);
    if (h1.length === 1 && lineas[primera]?.nivel === 1) {
        lineas = lineas.slice(primera + 1);
        while (lineas[0] && !lineas[0].texto.trim()) lineas.shift();
    }
    if (!lineas.some((l) => l.nivel)) return lineas.map((l) => l.texto).join('\n');

    // 3. El nivel de movimiento.
    const cuenta = new Map<number, number>();
    for (const l of lineas) if (l.nivel) cuenta.set(l.nivel, (cuenta.get(l.nivel) ?? 0) + 1);
    const niveles = [...cuenta.keys()].sort((a, b) => a - b);
    const movimiento = niveles.find((n) => cuenta.get(n)! >= 2) ?? niveles[0]!;

    return lineas
        .map((l) => {
            if (!l.nivel) return l.texto;
            const nuevo = Math.min(6, l.nivel <= movimiento ? 2 : l.nivel - movimiento + 2);
            return `${'#'.repeat(nuevo)} ${l.titulo}${l.cr}`;
        })
        .join('\n');
}
