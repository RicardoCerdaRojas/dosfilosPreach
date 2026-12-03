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
const reservas: string[] = [];
vi.mock('../../library/consulta/cuotaDeConsultas', () => ({ reservarConsulta: async (uid: string) => { if (!sinCuota) reservas.push(uid); return sinCuota; } }));

const { revisarPausaDelEsencial, usoDe } = await import('../pausaDelEsencial');
const vencida = { trial: { fin: new Date(Date.now() - 864e5) } };

beforeEach(() => { cuenta = undefined; sinCuota = null; reservas.length = 0; });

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
        await expect(revisarPausaDelEsencial('u1', 'sermon.generateDraft')).resolves.toBeUndefined();
        cuenta = { subscription: { planId: 'pro', status: 'active', id: 'sub_1' } };
        await expect(revisarPausaDelEsencial('u1', 'greekTutor.analyzeVerse')).resolves.toBeUndefined();
        expect(reservas).toEqual([]);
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

    it('esencial: la lectura reserva su consulta, y sin consultas se corta', async () => {
        cuenta = vencida;
        await expect(revisarPausaDelEsencial('u1', 'greekTutor.analyzeVerse')).resolves.toBeUndefined();
        expect(reservas).toEqual(['u1']);
        sinCuota = 'Alcanzaste tu límite de 20 consultas este mes.';
        await expect(revisarPausaDelEsencial('u1', 'hebrewTutor.analyzeVerse')).rejects.toMatchObject({
            code: 'resource-exhausted', details: { code: 'cuota-agotada' },
        });
    });

    it('lo pagado aparte se respeta: con paquete, la exégesis que COBRA sigue; la que no cobra, no', async () => {
        cuenta = { ...vencida, processingBalance: { packExegesisUsd: 2.5 } };
        await expect(revisarPausaDelEsencial('u1', 'exegesis.composeVerse')).resolves.toBeUndefined();
        await expect(revisarPausaDelEsencial('u1', 'exegesis.expository.macro')).rejects.toMatchObject({ details: { code: 'funcion-pausada' } });
        await expect(revisarPausaDelEsencial('u1', 'sermon.generateDraft')).rejects.toMatchObject({ details: { code: 'funcion-pausada' } });
        cuenta = { ...vencida, processingBalance: { packExegesisUsd: 0 } };
        await expect(revisarPausaDelEsencial('u1', 'exegesis.composeVerse')).rejects.toMatchObject({ details: { code: 'funcion-pausada' } });
    });
});

describe('los callables del asistente fuera del gateway también pausan (revisión adversarial)', () => {
    it('cada uno llama a revisarPausaDelEsencial', async () => {
        const { readFileSync } = await import('node:fs');
        const { join } = await import('node:path');
        const base = join(__dirname, '..', '..');
        const archivos = [
            'guided-sermon/runSocraticTurnLlm.ts', 'study-companion/orientStudy.ts', 'study-companion/buildStructuralPuzzle.ts',
            'passage-profile/profilePassage.ts', 'teaching-suite/proponerOutlineCurso.ts', 'sermon/findDissentingChunks.ts',
            'sermon/sanitizeSermonCitations.ts', 'pastoral-word-study/analyzeWordPastorally.ts', 'pastoral-word-study/identifyKeyWords.ts',
            'pastoral-word-study/suggestCanonicalParallels.ts', 'three-witnesses/examenCorazon.ts', 'three-witnesses/validateSeedWitnesses.ts',
            'three-witnesses/verifyTimelessPrinciple.ts', 'llm/runLlmPrompt.ts',
        ];
        for (const a of archivos) expect(readFileSync(join(base, a), 'utf8'), a).toMatch(/await revisarPausaDelEsencial\(/);
    });
});
