import type { CatalogEntry } from './catalog';

/**
 * Las confesiones que además son libros de la biblioteca de la plataforma
 * (`pd-<id>` bajo `__system__`, fase 4 de docs/FASE_CONFESIONES_PD_2026-12.md).
 * Los credos no: tienen texto en la validación pero no libro.
 *
 * Lo usan el generador de los libros (scripts/confesiones/librosDeConfesiones.ts)
 * y la validación confesional, que busca en esos libros las secciones
 * pertinentes a un sermón y vuelve de cada fragmento a su sección.
 */
export const CONFESIONES_DE_LA_BIBLIOTECA = [
    'westminster-confession',
    'westminster-shorter-catechism',
    'westminster-larger-catechism',
    'london-baptist-confession-1689',
    'baptist-catechism-1693',
    'savoy-declaration',
    'thirty-nine-articles',
    'belgic-confession',
    'heidelberg-catechism',
    'canons-of-dort',
    'augsburg-confession',
    // Fase 5a (2026-12-05).
    'westminster-confession-american',
    'westminster-larger-catechism-american',
    'scots-confession',
    'abstract-of-principles-1858',
] as const;

export type ConfesionDeLaBiblioteca = (typeof CONFESIONES_DE_LA_BIBLIOTECA)[number];

/**
 * Los textos americanos de Westminster difieren del de 1647 en 9 secciones de
 * la Confesión y 2 del Catecismo Mayor: casi todo el libro repite al de 1647.
 */
const VARIANTES: ReadonlySet<ConfesionDeLaBiblioteca> = new Set([
    'westminster-confession-american',
    'westminster-larger-catechism-american',
]);

/**
 * Las confesiones en las que busca la validación confesional: los libros sin
 * las variantes, que repetirían a Westminster 1647 y le darían doble voz.
 */
export const CONFESIONES_DE_LA_VALIDACION: readonly ConfesionDeLaBiblioteca[] =
    CONFESIONES_DE_LA_BIBLIOTECA.filter((id) => !VARIANTES.has(id));

/** Prefijo de los libros de dominio público de la plataforma (como `pd-jfb-1871`). */
export const idDelLibro = (confessionId: string) => `pd-${confessionId}`;

/** El id del documento de una sección: su referencia, sin «/» ni espacios. */
export function idDeSeccion(sectionReference: string): string {
    return sectionReference.replace(/[/]/g, '_').replace(/\s+/g, '-');
}

/** «Art.» solo delante de un número: «Augsburg Confession, Conclusion», no «Art. Conclusion». */
function plantillaPara(entrada: Pick<CatalogEntry, 'citation'>, ref: string): string {
    const plantilla = entrada.citation.short;
    return /^\d/.test(ref) ? plantilla : plantilla.replace(/Art\. (?=\{section_reference\})/, '');
}

/** La cita corta del catálogo con la referencia puesta: «WCF 1.1», «Belgic Confession, Art. 4». */
export function citaDeSeccion(entrada: Pick<CatalogEntry, 'citation'>, sectionReference: string): string {
    return plantillaPara(entrada, sectionReference).replace('{section_reference}', sectionReference);
}

/**
 * Lo inverso de `citaDeSeccion`: del encabezado de un fragmento del libro
 * («WCF 1.1») a la referencia de la sección («1.1»). `null` si el encabezado
 * no es de una sección (la portada del libro, con el título).
 */
export function referenciaDelEncabezado(encabezado: string, entrada: Pick<CatalogEntry, 'citation'>): string | null {
    const [antes = '', despues = ''] = entrada.citation.short.split('{section_reference}');
    for (const prefijo of [antes, antes.replace(/Art\. $/, '')]) {
        if (!encabezado.startsWith(prefijo) || !encabezado.endsWith(despues)) continue;
        const ref = encabezado.slice(prefijo.length, encabezado.length - despues.length).trim();
        // «Art. Conclusion» no es de ninguna sección: sin número no va «Art.».
        // Ninguna referencia lleva paréntesis: «WCF 1.1 (American)» no es «1.1 (American)» de 1647.
        if (ref && !/^Art\. /.test(ref) && !ref.includes('(') && citaDeSeccion(entrada, ref) === encabezado) return ref;
    }
    return null;
}
