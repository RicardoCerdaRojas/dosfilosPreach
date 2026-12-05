import { describe, expect, it } from 'vitest';
import { PARES, nivelesACopiar } from '../../../../scripts/confesiones/copiarNiveles';
import { loadLocalSeed } from '../loader';
import { idDeSeccion } from '../librosDeLaPlataforma';

/** Las secciones de una semilla como las leería el script, todas con nivel o sin él. */
const comoFirestore = (id: string, nivel?: string) =>
    loadLocalSeed(id)!.sections.map((s) => ({
        id: idDeSeccion(s.sectionReference),
        text: s.text,
        ...(nivel ? { doctrineLevel: nivel, levelRationale: `por qué ${s.sectionReference}`, reviewStatus: 'reviewed' } : {}),
    }));

describe('nivelesACopiar', () => {
    it('con las semillas reales: se copia todo lo que no cambió, y por texto (31.3 de 1647 → 31.2)', () => {
        const wcf = nivelesACopiar('westminster-confession', comoFirestore('westminster-confession', 'distinctive'), comoFirestore('westminster-confession-american'));
        // 171 − las 14 secciones con texto nuevo.
        expect(wcf).toHaveLength(157);
        const noCopiadas = comoFirestore('westminster-confession-american').map((s) => s.id).filter((id) => !wcf.some((c) => c.destinoId === id));
        expect(noCopiadas).toEqual(['5.5', '7.3', '9.1', '16.6', '20.4', '21.1', '21.5', '22.3', '22.7', '23.3', '24.4', '25.6', '27.2', '31.1']);
        expect(wcf.find((c) => c.destinoId === '31.2')).toMatchObject({ origenId: '31.3', campos: { levelCopiedFrom: 'westminster-confession/31.3', reviewStatus: 'reviewed', levelRationale: 'por qué 31.3' } });
        expect(wcf.every((c) => c.destinoId === c.origenId || c.destinoId.startsWith('31.'))).toBe(true);

        const wlc = nivelesACopiar('westminster-larger-catechism', comoFirestore('westminster-larger-catechism', 'core'), comoFirestore('westminster-larger-catechism-american'));
        expect(wlc).toHaveLength(190);
        expect(wlc.some((c) => ['Q3', 'Q96', 'Q109', 'Q132', 'Q142', 'Q190'].includes(c.destinoId))).toBe(false);
        expect(PARES.map((p) => p.destino)).toEqual(['westminster-confession-american', 'westminster-larger-catechism-american']);
    });

    it('no pisa un nivel ya puesto, no copia lo que el origen no tiene etiquetado y no adivina entre textos repetidos', () => {
        const origen = [
            { id: '1.1', text: 'Uno.', doctrineLevel: 'core', levelRationale: 'r', reviewStatus: 'pending-pastoral-review' },
            { id: '1.2', text: 'Dos.', doctrineLevel: undefined },
            { id: '1.3', text: 'Tres.', doctrineLevel: 'distinctive' },
            { id: '1.4', text: 'Tres.', doctrineLevel: 'core' },
            { id: '1.5', text: 'Cinco.', doctrineLevel: 'inventado' },
        ];
        const destino = [
            { id: '1.1', text: '  Uno. ' },
            { id: '1.2', text: 'Dos.' },
            { id: '1.3', text: 'Tres.' },
            { id: '1.5', text: 'Cinco.' },
            { id: '1.6', text: 'Uno.', doctrineLevel: 'open-evangelical' },
        ];
        const r = nivelesACopiar('x', origen, destino);
        expect(r).toEqual([{ destinoId: '1.1', origenId: '1.1', campos: { doctrineLevel: 'core', levelRationale: 'r', reviewStatus: 'pending-pastoral-review', levelCopiedFrom: 'x/1.1' } }]);
    });
});
