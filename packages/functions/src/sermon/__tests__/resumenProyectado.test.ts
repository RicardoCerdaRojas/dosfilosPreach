import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const q = vi.hoisted(() => {
    const seleccionados: string[][] = [];
    const doc = {
        id: 's1',
        data: () => ({
            userId: 'u1', title: 'El Dios que persigue', status: 'published', content: 'Texto.',
            preachingHistory: [{ date: { toMillis: () => 1 } }], wizardProgress: { currentStep: 3, passage: 'Jonás 1', lastSaved: null },
        }),
    };
    const consulta: Record<string, unknown> = {};
    consulta.where = () => consulta;
    consulta.orderBy = () => consulta;
    consulta.limit = () => consulta;
    consulta.select = (...campos: string[]) => {
        seleccionados.push(campos);
        return consulta;
    };
    consulta.get = async () => ({ docs: [doc] });
    return { seleccionados, consulta };
});
vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('firebase-admin/firestore', async (orig) => ({ ...(await orig<object>()), getFirestore: () => ({ collection: () => q.consulta }) }));

import { getSermonsListSummary, SUMMARY_FIELDS } from '../getSermonsListSummary';

describe('la lista lee solo lo que usa (fase 6.3)', () => {
    it('REGRESIÓN: pide una proyección (antes leía el documento entero, con el borrador del asistente)', async () => {
        const r = await (getSermonsListSummary as unknown as (req: unknown) => Promise<{ sermons: any[] }>)({ auth: { uid: 'u1' }, data: {} });
        expect(q.seleccionados[0]).toEqual([...SUMMARY_FIELDS]);
        expect(SUMMARY_FIELDS).not.toContain('wizardProgress');
        expect(r.sermons[0]).toMatchObject({ id: 's1', hasContent: true, timesPreached: 1, wizardProgress: { currentStep: 3, passage: 'Jonás 1' } });
        expect(r.sermons[0].content).toBeUndefined();
    });

    it('todo campo que el resumen lee está en la proyección (si no, llegaría vacío sin aviso)', () => {
        const src = readFileSync(join(__dirname, '../getSermonsListSummary.ts'), 'utf8');
        const leidos = new Set([...src.matchAll(/\bd\.([a-zA-Z]+)/g)].map((m) => m[1]!));
        const raices = new Set(SUMMARY_FIELDS.map((f) => f.split('.')[0]));
        for (const campo of leidos) expect(raices.has(campo), campo).toBe(true);
        for (const sub of [...src.matchAll(/\bwp\.([a-zA-Z]+)/g)].map((m) => m[1]!)) expect(SUMMARY_FIELDS, `wizardProgress.${sub}`).toContain(`wizardProgress.${sub}`);
    });
});
