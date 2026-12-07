/**
 * Qué sermones se guardan solos para predicar sin conexión (lote «Preparar
 * sin olvidos»). Antes el maletín era manual: nada guardaba el sermón del
 * domingo, y en una iglesia sin red el púlpito dependía de la caché.
 *
 * Se guardan: el que ofrece el inicio, los que tienen fecha esta semana y las
 * dos próximas semanas sin predicar del plan. Como mucho cinco. Una copia se
 * renueva si el sermón cambió después de guardarla.
 */
export interface BriefcaseCandidate {
    id: string;
    title: string;
    updatedAt?: Date;
}

export const AUTO_BRIEFCASE_MAX = 5;

export function briefcaseTargets<T extends BriefcaseCandidate>(groups: {
    next?: T | null;
    thisWeek: readonly T[];
    planUpcoming: readonly T[];
}): T[] {
    const out: T[] = [];
    const add = (s: T | null | undefined) => {
        if (s && !out.some((o) => o.id === s.id)) out.push(s);
    };
    add(groups.next);
    groups.thisWeek.forEach(add);
    groups.planUpcoming.slice(0, 2).forEach(add);
    return out.slice(0, AUTO_BRIEFCASE_MAX);
}

/**
 * Los que faltan en el maletín o cuya copia es de una versión anterior. Se
 * compara la versión del SERMÓN guardado con la del servidor, nunca con la
 * hora del iPad: con el reloj adelantado, una corrección hecha después en la
 * web parecía vieja y la copia no se renovaba (revisión adversarial).
 */
export function pendingSaves<T extends BriefcaseCandidate>(targets: readonly T[], savedVersion: ReadonlyMap<string, Date>): T[] {
    return targets.filter((s) => {
        const saved = savedVersion.get(s.id);
        if (!saved) return true;
        return !!s.updatedAt && s.updatedAt.getTime() > saved.getTime();
    });
}
