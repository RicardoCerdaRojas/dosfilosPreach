import { buildMovementBudgets, defaultTargetMinutes, storedDay } from '@dosfilos/domain';

import { extractSectionsWithBody } from '@/core/utils/sermonSections';

/**
 * Lo que el pastor necesita saber del sermón ANTES de subir (lote «Preparar
 * sin olvidos»), dicho igual que en el púlpito: la misma duración (la elegida
 * o la del texto), los mismos movimientos con el mismo presupuesto. Antes el
 * detalle no mostraba nada de esto y el inicio daba dos duraciones distintas.
 */
export interface SermonPrep {
    /** Día de predicación «AAAA-MM-DD», si el pastor lo puso. */
    preachDay: string | null;
    targetMinutes: number;
    /** La duración la eligió el pastor (si no, sale del texto). */
    chosen: boolean;
    movements: { slug: string; title: string; minutes: number }[];
    lastRehearsal: { totalSeconds: number; at: string } | null;
}

export function sermonPrep(args: {
    sermonId: string;
    content: string;
    scheduledDate?: Date | string | null;
    /** Duración elegida a mano (targetMinutesBySermon). */
    fixedMinutes?: number;
    /** Presupuestos fijados a mano, con clave «sermonId|slug» (como el púlpito). */
    budgetOverrides: Readonly<Record<string, number>>;
    rehearsals?: readonly { totalSeconds: number; at: string }[];
    /** Rótulo del primer tramo sin título (la apertura). */
    openingTitle: string;
}): SermonPrep {
    const targetMinutes = args.fixedMinutes ?? defaultTargetMinutes(args.content);
    const sections = extractSectionsWithBody(args.content);
    const overrides = Object.fromEntries(
        sections
            .map((s) => [s.slug, args.budgetOverrides[`${args.sermonId}|${s.slug}`]] as const)
            .filter(([, v]) => typeof v === 'number'),
    ) as Record<string, number>;
    const budgets = buildMovementBudgets(
        sections.map((s) => ({ slug: s.slug, title: s.title || args.openingTitle, body: s.body })),
        targetMinutes * 60,
        overrides,
    );
    const last = args.rehearsals?.[0];
    return {
        preachDay: storedDay(args.scheduledDate ?? null),
        targetMinutes,
        chosen: args.fixedMinutes !== undefined,
        movements: budgets.map((b) => ({ slug: b.slug, title: b.title, minutes: Math.max(1, Math.round(b.seconds / 60)) })),
        lastRehearsal: last ? { totalSeconds: last.totalSeconds, at: last.at } : null,
    };
}

/** «AAAA-MM-DD» como fecha LOCAL (para mostrarla sin correrse un día). */
export function localDate(day: string): Date {
    return new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
}

/** m:ss */
export function minutesSeconds(total: number): string {
    const s = Math.max(0, Math.round(total));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
