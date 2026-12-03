import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Fase 2 del relanzamiento: en el acceso esencial, el servidor pausa el
 * trabajo nuevo con el asistente y cuenta la lectura contra las 20 consultas.
 */
let cuenta: Record<string, unknown> | undefined;
let sinCuota: string | null = null;
vi.mock('firebase-admin', () => ({
    firestore: () => ({ collection: () => ({ doc: () => ({ get: async () => ({ data: () => cuenta }) }) }) }),
}));
vi.mock('../../library/consulta/cuotaDeConsultas', () => ({ revisarCuota: async () => sinCuota }));

const { revisarPausaDelEsencial, usoDe } = await import('../pausaDelEsencial');
const vencida = { trial: { fin: new Date(Date.now() - 864e5) } };

beforeEach(() => { cuenta = undefined; sinCuota = null; });

describe('usoDe', () => {
    it('el Analizador y traducir una cita son lectura; sermón, exégesis y series, trabajo nuevo', () => {
        expect(usoDe('greekTutor.analyzeVerse')).toBe('lectura');
        expect(usoDe('hebrewTutor.analyzeVerse')).toBe('lectura');
        expect(usoDe('sermon.translateCitation')).toBe('lectura');
        for (const f of ['sermon.generateDraft', 'sermon.consult', 'exegesis.composeVerse', 'series.generateStructure', 'otra.cosa']) {
            expect(usoDe(f)).toBe('trabajo-nuevo');
        }
    });
});

describe('revisarPausaDelEsencial', () => {
    it('fuera del esencial no cambia nada ni cuenta consultas', async () => {
        cuenta = { trial: { fin: new Date(Date.now() + 5 * 864e5) } };
        await expect(revisarPausaDelEsencial('u1', 'sermon.generateDraft')).resolves.toEqual({ contarConsulta: false });
        cuenta = { subscription: { planId: 'pro', status: 'active', id: 'sub_1' } };
        await expect(revisarPausaDelEsencial('u1', 'greekTutor.analyzeVerse')).resolves.toEqual({ contarConsulta: false });
    });

    it('esencial: el trabajo nuevo se pausa con código propio', async () => {
        cuenta = vencida;
        await expect(revisarPausaDelEsencial('u1', 'exegesis.generateStep')).rejects.toMatchObject({
            code: 'failed-precondition', details: { code: 'funcion-pausada', feature: 'exegesis.generateStep' },
        });
        // La Pro morosa de abril también: `planId` pro no la salva.
        cuenta = { subscription: { planId: 'pro', status: 'past_due', id: 'sub_1', pastDueSince: new Date(Date.now() - 90 * 864e5) } };
        await expect(revisarPausaDelEsencial('u1', 'sermon.generateDraft')).rejects.toMatchObject({ details: { code: 'funcion-pausada' } });
    });

    it('esencial: la lectura cuenta como consulta, y sin consultas se corta', async () => {
        cuenta = vencida;
        await expect(revisarPausaDelEsencial('u1', 'greekTutor.analyzeVerse')).resolves.toEqual({ contarConsulta: true });
        sinCuota = 'Alcanzaste tu límite de 20 consultas este mes.';
        await expect(revisarPausaDelEsencial('u1', 'hebrewTutor.analyzeVerse')).rejects.toMatchObject({
            code: 'resource-exhausted', details: { code: 'cuota-agotada' },
        });
    });

    it('lo pagado aparte se respeta: con saldo de paquete de exégesis, la exégesis sigue', async () => {
        cuenta = { ...vencida, processingBalance: { packExegesisUsd: 2.5 } };
        await expect(revisarPausaDelEsencial('u1', 'exegesis.composeVerse')).resolves.toEqual({ contarConsulta: false });
        await expect(revisarPausaDelEsencial('u1', 'sermon.generateDraft')).rejects.toMatchObject({ details: { code: 'funcion-pausada' } });
        cuenta = { ...vencida, processingBalance: { packExegesisUsd: 0 } };
        await expect(revisarPausaDelEsencial('u1', 'exegesis.composeVerse')).rejects.toMatchObject({ details: { code: 'funcion-pausada' } });
    });
});
