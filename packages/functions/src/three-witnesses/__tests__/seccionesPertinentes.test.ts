import { describe, expect, it, vi } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import { CONFESSION_CATALOG } from '../../admin/confessions/catalog';
import { loadLocalSeed } from '../../admin/confessions/loader';
import {
    CONFESIONES_DE_LA_BIBLIOTECA,
    CONFESIONES_DE_LA_VALIDACION,
    citaDeSeccion,
    idDeSeccion,
    referenciaDelEncabezado,
} from '../../admin/confessions/librosDeLaPlataforma';
import { CREDOS, POR_CONFESION, SELECCION_VERSION, TOPE_DE_SECCIONES, combinar, referenciasCercanas, seccionesPertinentes } from '../seccionesPertinentes';
import type { TraditionSection } from '../prompts';

describe('referenciaDelEncabezado', () => {
    it.each(CONFESIONES_DE_LA_BIBLIOTECA)('%s: de cada encabezado del libro vuelve a su referencia', (id) => {
        const entrada = CONFESSION_CATALOG.find((c) => c.id === id)!;
        for (const s of loadLocalSeed(id)!.sections) {
            expect(referenciaDelEncabezado(citaDeSeccion(entrada, s.sectionReference), entrada), s.sectionReference)
                .toBe(s.sectionReference);
        }
        // La portada del libro (su título) no es una sección.
        expect(referenciaDelEncabezado(entrada.title, entrada)).toBeNull();
    });

    it('«Art.» va y vuelve solo con número', () => {
        const augsburgo = CONFESSION_CATALOG.find((c) => c.id === 'augsburg-confession')!;
        expect(referenciaDelEncabezado('Augsburg Confession, Art. 4', augsburgo)).toBe('4');
        expect(referenciaDelEncabezado('Augsburg Confession, Conclusion', augsburgo)).toBe('Conclusion');
        expect(referenciaDelEncabezado('Augsburg Confession, Art. Conclusion', augsburgo)).toBeNull();
        expect(referenciaDelEncabezado('WCF 1.1', augsburgo)).toBeNull();
    });

    it('el texto americano y el de 1647 no se confunden', () => {
        const wcf = CONFESSION_CATALOG.find((c) => c.id === 'westminster-confession')!;
        const am = CONFESSION_CATALOG.find((c) => c.id === 'westminster-confession-american')!;
        expect(referenciaDelEncabezado('WCF 1.1 (American)', wcf)).toBeNull();
        expect(referenciaDelEncabezado('WCF 1.1', am)).toBeNull();
        expect(referenciaDelEncabezado('WCF 31.2 (American)', am)).toBe('31.2');
        expect(referenciaDelEncabezado('Scots Confession, ch. 18', CONFESSION_CATALOG.find((c) => c.id === 'scots-confession')!)).toBe('18');
    });
});

describe('referenciasCercanas', () => {
    it('en orden de cercanía, sin repetir, sin la portada y con tope', () => {
        const encabezados = ['The Westminster Confession of Faith', 'WCF 3.1', 'WCF 3.1', null, 'WCF 1.1', 'WCF 11.1', 'WCF 3.2', 'WCF 8.8', 'WCF 9.9'];
        expect(referenciasCercanas(encabezados, 'westminster-confession')).toEqual(['3.1', '1.1', '11.1', '3.2', '8.8']);
        expect(referenciasCercanas(encabezados, 'westminster-confession', 2)).toEqual(['3.1', '1.1']);
        expect(referenciasCercanas(encabezados, 'no-existe')).toEqual([]);
    });
});

const sec = (tradition: string, sectionReference: string, doctrineLevel: TraditionSection['doctrineLevel'] = 'core'): TraditionSection =>
    ({ tradition, sectionReference, doctrineLevel, text: `${tradition} ${sectionReference}` });

describe('versión de la selección', () => {
    it('cambia con la lista de confesiones: si cambia la lista, cambia la versión', () => {
        // Al tocar la lista, sube SELECCION_VERSION y actualiza esta pareja:
        // los resultados guardados con la lista anterior no sirven.
        expect({ version: SELECCION_VERSION, confesiones: CONFESIONES_DE_LA_VALIDACION.length, ultima: CONFESIONES_DE_LA_VALIDACION.at(-1) })
            .toEqual({ version: 's3', confesiones: 13, ultima: 'abstract-of-principles-1858' });
    });
});

describe('tope', () => {
    it('caben todas: las secciones de los credos y 5 de cada confesión', () => {
        const deLosCredos = CREDOS.reduce((n, id) => n + loadLocalSeed(id)!.sections.length, 0);
        expect(deLosCredos).toBe(17);
        expect(deLosCredos + CONFESIONES_DE_LA_VALIDACION.length * POR_CONFESION).toBeLessThanOrEqual(TOPE_DE_SECCIONES);
    });
});

describe('combinar', () => {
    it('credos primero, sin las abiertas, sin repetir y con tope', () => {
        const credos = [sec('Nicene Creed', '1'), sec('Nicene Creed', '2')];
        const otras = [sec('WCF', '3.1', 'distinctive'), sec('WCF', '3.1', 'distinctive'), sec('WCF', '21.1', 'open-evangelical'), sec('LBCF', '1.1')];
        expect(combinar(credos, otras, 80).map((s) => `${s.tradition} ${s.sectionReference}`))
            .toEqual(['Nicene Creed 1', 'Nicene Creed 2', 'WCF 3.1', 'LBCF 1.1']);
        expect(combinar(credos, otras, 3)).toHaveLength(3);
    });
});

/** Un Firestore de juguete con lo justo: catálogo, secciones, fragmentos con vecinos y getAll. */
function firestoreFalso(opciones: { fallaEn?: string } = {}) {
    const consultas: Array<{ resourceId?: unknown; userId?: unknown; limit: number }> = [];
    const seccion = (confessionId: string, id: string) => {
        const seed = loadLocalSeed(confessionId);
        const s = seed?.sections.find((x) => idDeSeccion(x.sectionReference) === id);
        const esCredo = confessionId.includes('creed') || confessionId.includes('chalcedon');
        // La sección 1.1 de Westminster sin etiquetar: no tiene que entrar.
        const nivel = esCredo ? 'core' : confessionId === 'westminster-confession' && id === '1.1' ? undefined : 'distinctive';
        return {
            id,
            exists: !!s || confessionId.includes('creed') || confessionId.includes('chalcedon'),
            data: () => ({ sectionReference: s?.sectionReference ?? id, text: s?.text ?? `texto ${id}`, doctrineLevel: nivel, order: Number(id) || 0 }),
            get: (k: string) => (k === 'order' ? Number(id) || 0 : undefined),
        };
    };
    const db = {
        collection: (nombre: string) => {
            if (nombre === 'confessions') {
                return {
                    get: async () => ({ forEach: (fn: (d: unknown) => void) => CONFESSION_CATALOG.forEach((c) => fn({ id: c.id, data: () => ({ shortTitle: c.shortTitle }) })) }),
                    doc: (confessionId: string) => ({
                        collection: () => ({
                            get: async () => ({ docs: ['1', '2', '3'].map((i) => seccion(confessionId, i)) }),
                            doc: (id: string) => ({ confessionId, id }),
                        }),
                    }),
                };
            }
            // document_chunks
            const filtros: Record<string, unknown> = {};
            const q = {
                where: (campo: string, _op: string, valor: unknown) => { filtros[campo] = valor; return q; },
                findNearest: (o: { limit: number }) => ({
                    get: async () => {
                        consultas.push({ resourceId: filtros.resourceId, userId: filtros.userId, limit: o.limit });
                        const id = String(filtros.resourceId).replace(/^pd-/, '');
                        if (id === opciones.fallaEn) throw new Error('índice caído');
                        const entrada = CONFESSION_CATALOG.find((c) => c.id === id)!;
                        // Primero las referencias con espacios («Part I Summary»): las que piden id saneado.
                        const refs = loadLocalSeed(id)!.sections.map((s) => s.sectionReference)
                            .sort((a, b) => Number(/\s/.test(b)) - Number(/\s/.test(a))).slice(0, 8);
                        const encabezados = [entrada.title, ...refs.flatMap((r) => [citaDeSeccion(entrada, r), citaDeSeccion(entrada, r)])];
                        return { docs: encabezados.slice(0, o.limit).map((section) => ({ get: () => ({ section }) })) };
                    },
                }),
            };
            return q;
        },
        getAll: async (...refs: Array<{ confessionId: string; id: string }>) => refs.map((r) => seccion(r.confessionId, r.id)),
    };
    return { db: db as unknown as Firestore, consultas };
}

describe('seccionesPertinentes', () => {
    it('los credos siempre y, de cada confesión, sus secciones más cercanas', async () => {
        const { db, consultas } = firestoreFalso();
        const vectorDe = vi.fn(async () => [0.1, 0.2]);
        const r = await seccionesPertinentes({ db, vectorDe }, 'Dios elige por gracia', 85);

        expect(vectorDe).toHaveBeenCalledWith('Dios elige por gracia');
        // Cada libro de la plataforma, filtrado por su id y por el dueño compartido;
        // los textos americanos de Westminster no: repetirían al de 1647.
        expect(consultas.map((c) => c.resourceId).sort()).toEqual(CONFESIONES_DE_LA_VALIDACION.map((id) => `pd-${id}`).sort());
        expect(CONFESIONES_DE_LA_VALIDACION).toHaveLength(CONFESIONES_DE_LA_BIBLIOTECA.length - 2);
        expect(CONFESIONES_DE_LA_VALIDACION.some((id) => id.endsWith('-american'))).toBe(false);
        expect(consultas.every((c) => c.userId === '__system__')).toBe(true);

        const porTradicion = new Map<string, number>();
        r.forEach((s) => porTradicion.set(s.tradition, (porTradicion.get(s.tradition) ?? 0) + 1));
        for (const id of CREDOS) {
            const corto = CONFESSION_CATALOG.find((c) => c.id === id)!.shortTitle;
            expect(porTradicion.get(corto), id).toBe(3);
        }
        for (const id of CONFESIONES_DE_LA_VALIDACION) {
            const corto = CONFESSION_CATALOG.find((c) => c.id === id)!.shortTitle;
            expect(porTradicion.get(corto), id).toBe(POR_CONFESION);
        }
        expect(porTradicion.has('WCF (American)')).toBe(false);
        // Los credos van primero.
        expect(r.slice(0, 12).every((s) => CREDOS.some((id) => CONFESSION_CATALOG.find((c) => c.id === id)!.shortTitle === s.tradition))).toBe(true);
        // Los credos (3 cada uno en este Firestore de juguete) + 5 por confesión: nada queda fuera.
        expect(r).toHaveLength(CREDOS.length * 3 + CONFESIONES_DE_LA_VALIDACION.length * POR_CONFESION);
        expect(r.length).toBeLessThanOrEqual(85);
    });

    it('lee la sección por su id saneado («Part I Summary» → «Part-I-Summary»)', async () => {
        const { db } = firestoreFalso();
        const r = await seccionesPertinentes({ db, vectorDe: async () => [1] }, 'x', 200);
        const refs = r.filter((s) => s.tradition === 'Augsburg Confession').map((s) => s.sectionReference);
        expect(refs.length).toBe(POR_CONFESION);
        expect(refs).toContain('Part I Summary');
        expect(refs.every((ref) => loadLocalSeed('augsburg-confession')!.sections.some((s) => s.sectionReference === ref))).toBe(true);
    });

    it('una sección sin nivel asignado no entra: entra la siguiente más cercana', async () => {
        const { db } = firestoreFalso();
        const r = await seccionesPertinentes({ db, vectorDe: async () => [1] }, 'x', 200);
        const wcf = r.filter((s) => s.tradition === 'WCF').map((s) => s.sectionReference);
        expect(wcf).not.toContain('1.1');
        expect(wcf).toEqual(['1.2', '1.3', '1.4', '1.5', '1.6']);
    });

    it('el modo rápido usa solo los credos y no busca', async () => {
        const { db, consultas } = firestoreFalso();
        const vectorDe = vi.fn(async () => [1]);
        const r = await seccionesPertinentes({ db, vectorDe }, 'x', 80, { soloCredos: true });
        expect(vectorDe).not.toHaveBeenCalled();
        expect(consultas).toHaveLength(0);
        expect(r).toHaveLength(12);
    });

    it('sin vector, quedan los credos', async () => {
        const { db, consultas } = firestoreFalso();
        const r = await seccionesPertinentes({ db, vectorDe: async () => { throw new Error('402'); } }, 'x', 80);
        expect(consultas).toHaveLength(0);
        expect(r).toHaveLength(12);
    });

    it('una confesión que falla no tumba a las demás', async () => {
        const { db } = firestoreFalso({ fallaEn: 'westminster-confession' });
        const r = await seccionesPertinentes({ db, vectorDe: async () => [1] }, 'x', 200);
        expect(r.some((s) => s.tradition === 'WCF')).toBe(false);
        expect(r.some((s) => s.tradition === 'Heidelberg Catechism')).toBe(true);
    });

    it('respeta el tope', async () => {
        const { db } = firestoreFalso();
        expect(await seccionesPertinentes({ db, vectorDe: async () => [1] }, 'x', 20)).toHaveLength(20);
    });
});
