import * as admin from 'firebase-admin';
import type { Locale, PrecioDePlan } from '../templates/ciclo/CorreoDelCiclo';
import { PRECIO_MENSUAL_USD } from '../../billing/preciosDeLosPlanes';

/**
 * Lo que necesitan el envío del ciclo Y su vista previa, sin arrastrar el
 * cliente de correo (la vista previa no envía: no declara los secretos).
 */

const db = () => admin.firestore();

export const REMITENTE_DEL_FUNDADOR = 'Ricardo Cerda <ricardo@dosfilos.com>';

/** Precios confirmados (D9), por si `plans` no se pudiera leer: los de siempre, en un solo lugar. */
const PRECIOS_DE_RESPALDO: Record<string, number> = { ...PRECIO_MENSUAL_USD };
const NOMBRES: Record<Locale, Record<string, string>> = {
    es: { basic: 'Personal', pro: 'Pro', team: 'Equipo' },
    en: { basic: 'Personal', pro: 'Pro', team: 'Team' },
};

export async function leerPrecios(): Promise<Record<string, number>> {
    const precios = { ...PRECIOS_DE_RESPALDO };
    try {
        const docs = await db().getAll(...Object.keys(PRECIOS_DE_RESPALDO).map((id) => db().collection('plans').doc(id)));
        for (const d of docs) {
            const m = Number(d.get('pricing.monthly'));
            if (d.exists && Number.isFinite(m) && m > 0) precios[d.id] = m;
        }
    } catch (e) {
        console.warn('[ciclo] no se pudieron leer los planes; uso los precios confirmados', e);
    }
    return precios;
}

export function preciosEn(precios: Record<string, number>, locale: Locale): PrecioDePlan[] {
    return Object.entries(precios).map(([id, mensual]) => ({ nombre: NOMBRES[locale][id] ?? id, mensual }));
}

export function fechaLarga(d: Date, zona: string, locale: Locale): string {
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-ES', { timeZone: zona, day: 'numeric', month: 'long' }).format(d);
}

export function primerNombre(nombre: unknown, locale: Locale): string {
    const n = typeof nombre === 'string' ? nombre.trim().split(/\s+/)[0] : '';
    return n || (locale === 'en' ? 'Preacher' : 'Predicador');
}

