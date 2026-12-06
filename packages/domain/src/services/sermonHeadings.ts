/**
 * Los niveles de título de un sermón, en el formato de Preach: `##` es un
 * movimiento (sección del púlpito, menú «Secciones») y `###` o más hondo, un
 * subtítulo dentro del movimiento. El asistente escribe así; un markdown
 * pegado a mano puede traer `#` (medido en producción, 2026-12-06: 5 de 217
 * sermones, todos creados en blanco).
 *
 * Regla (D1 de la corrección de títulos, aprobada por el fundador):
 *   1. Sin ningún `#`, el texto no se toca (los sermones del asistente).
 *   2. Un solo `#` que es la primera línea con texto: es el título repetido;
 *      se quita (como `stripSermonHeader` en el paso de Facultad).
 *   3. Si no, el nivel de movimiento es el más alto que se repite al menos dos
 *      veces (si ninguno se repite, el más alto que haya). Ese nivel y los más
 *      altos pasan a `##`; los más bajos bajan en la misma medida, desde `###`.
 * No toca lo que va dentro de un bloque de código (```).
 */

const TITULO_RE = /^(#{1,6})\s+(.*\S)\s*$/;
const CERCO_RE = /^\s*(```|~~~)/;

interface Linea {
    texto: string;
    nivel: number | null;
    titulo: string;
}

function leer(markdown: string): Linea[] {
    let enCodigo = false;
    return markdown.split('\n').map((texto) => {
        if (CERCO_RE.test(texto)) {
            enCodigo = !enCodigo;
            return { texto, nivel: null, titulo: '' };
        }
        const m = enCodigo ? null : TITULO_RE.exec(texto);
        return m ? { texto, nivel: m[1]!.length, titulo: m[2]! } : { texto, nivel: null, titulo: '' };
    });
}

export function normalizeSermonHeadings(markdown: string): string {
    if (!markdown) return markdown;
    let lineas = leer(markdown);
    if (!lineas.some((l) => l.nivel === 1)) return markdown;

    // 2. El título repetido arriba.
    const primera = lineas.findIndex((l) => l.texto.trim());
    const h1 = lineas.filter((l) => l.nivel === 1);
    if (h1.length === 1 && lineas[primera]?.nivel === 1) {
        lineas = lineas.slice(primera + 1);
        while (lineas[0] && !lineas[0].texto.trim()) lineas.shift();
        return lineas.map((l) => l.texto).join('\n');
    }

    // 3. El nivel de movimiento.
    const cuenta = new Map<number, number>();
    for (const l of lineas) if (l.nivel) cuenta.set(l.nivel, (cuenta.get(l.nivel) ?? 0) + 1);
    const niveles = [...cuenta.keys()].sort((a, b) => a - b);
    const movimiento = niveles.find((n) => cuenta.get(n)! >= 2) ?? niveles[0]!;

    return lineas
        .map((l) => {
            if (!l.nivel) return l.texto;
            const nuevo = Math.min(6, l.nivel <= movimiento ? 2 : l.nivel - movimiento + 2);
            return `${'#'.repeat(nuevo)} ${l.titulo}`;
        })
        .join('\n');
}
