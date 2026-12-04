/**
 * El mes de inicio de una serie para mostrar («ago 2026»), o `null` si no
 * tiene una fecha válida. Hay series viejas (enero y febrero de 2026, de un
 * flujo anterior) guardadas con `startDate: null`: el repositorio las lee como
 * `undefined` y `new Date(undefined)` pintaba «INVALID DATE» en el Planificador.
 */
export function mesDeInicio(
    fecha: Date | string | number | null | undefined,
    locale: string,
    mes: 'short' | 'long' = 'short',
): string | null {
    if (fecha === null || fecha === undefined || fecha === '') return null;
    const d = fecha instanceof Date ? fecha : new Date(fecha);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString(locale, { month: mes, year: 'numeric' });
}
