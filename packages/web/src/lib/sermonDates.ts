import { storedDay } from '@dosfilos/domain';

/**
 * Fechas de la lista y el detalle de sermones (fase 3). Todo pasa por el DÍA
 * (`storedDay`): una fecha de predicación es un día del calendario, no un
 * instante, y las viejas se guardaron a medianoche UTC.
 */

const desdeDia = (dia: string) => {
    const [y, m, d] = dia.split('-').map(Number) as [number, number, number];
    return new Date(y, m - 1, d, 12);
};

/** «dom 6 dic» (o «dom 6 dic 2027» si no es este año). */
export function formatSermonDay(fecha: Date | null | undefined, lang: string, now: Date = new Date()): string | null {
    const dia = storedDay(fecha);
    if (!dia) return null;
    const f = desdeDia(dia);
    return f.toLocaleDateString(lang, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        ...(f.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
    });
}

/** «domingo 6 de diciembre de 2026», para el título accesible. */
export function formatSermonDayLong(fecha: Date | null | undefined, lang: string): string | null {
    const dia = storedDay(fecha);
    return dia ? desdeDia(dia).toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : null;
}

/** El valor de `<input type="date">` para una fecha guardada. */
export function sermonDayInputValue(fecha: Date | null | undefined): string {
    return storedDay(fecha) ?? '';
}

/** «hoy», «ayer», «hace 3 días», «hace 2 meses»: cuánto hace que se editó. */
export function formatEditedAgo(fecha: Date, lang: string, now: Date = new Date()): string {
    const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
    const a = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate()).getTime();
    const b = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dias = Math.round((a - b) / 86_400_000);
    if (dias > -7) return rtf.format(Math.min(dias, 0), 'day');
    if (dias > -30) return rtf.format(Math.round(dias / 7), 'week');
    if (dias > -365) return rtf.format(Math.round(dias / 30), 'month');
    return rtf.format(Math.round(dias / 365), 'year');
}
