import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * La carga de confesiones (2026-12-05): escribe los textos de prueba, NO borra
 * el nivel doctrinal ni la revisión pastoral al volver a cargar (merge), y
 * divide en lotes (Firestore admite 500 escrituras por lote).
 */
const escrituras: Array<{ ruta: string; datos: Record<string, unknown>; opciones?: { merge?: boolean } }> = [];
let lotes = 0;
vi.mock('firebase-functions/v2/https', async (orig) => ({ ...(await orig<object>()), onCall: (_o: unknown, h: unknown) => h }));
vi.mock('../../../config/appCheckOptions', () => ({ appCheckCallableOptions: () => ({}) }));
vi.mock('../../auditLog', () => ({ writeAuditLog: () => undefined }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => '__ahora__' } }));
vi.mock('firebase-admin', () => {
    const docRef = (ruta: string): any => ({
        ruta,
        get: async () => ({ exists: true, data: () => ({ role: 'super_admin' }) }),
        set: async (datos: Record<string, unknown>) => { escrituras.push({ ruta, datos }); },
        collection: (c: string) => ({ doc: (id: string) => docRef(`${ruta}/${c}/${id}`) }),
    });
    return {
        firestore: () => ({
            collection: (c: string) => ({ doc: (id: string) => docRef(`${c}/${id}`) }),
            batch: () => {
                lotes++;
                const pendientes: typeof escrituras = [];
                return {
                    set: (ref: { ruta: string }, datos: Record<string, unknown>, opciones?: { merge?: boolean }) => { pendientes.push({ ruta: ref.ruta, datos, opciones }); },
                    commit: async () => { escrituras.push(...pendientes); },
                };
            },
        }),
    };
});

const { ingestCoreLibraryConfessions } = await import('../ingestCoreLibrary');
const cargar = (ids: string[]) =>
    (ingestCoreLibraryConfessions as unknown as (r: unknown) => Promise<{ report: Array<{ id: string; status: string; sectionCount: number }> }>)(
        { auth: { uid: 'admin' }, data: { confessionIds: ids } });

beforeEach(() => { escrituras.length = 0; lotes = 0; });

describe('ingestCoreLibraryConfessions', () => {
    it('carga la 1689 completa: secciones con sus textos de prueba, en merge', async () => {
        const r = await cargar(['london-baptist-confession-1689']);
        expect(r.report).toEqual([{ id: 'london-baptist-confession-1689', status: 'ingested', sectionCount: 160 }]);
        const secciones = escrituras.filter((e) => e.ruta.includes('/sections/'));
        expect(secciones).toHaveLength(160);
        const s11 = secciones.find((e) => e.ruta.endsWith('/sections/1.1'))!;
        expect(s11.opciones).toEqual({ merge: true });
        expect(s11.datos.proofTexts).toEqual(expect.arrayContaining(['2Tim.3.15-2Tim.3.17']));
        // El merge no debe traer campos que pisen la revisión pastoral.
        for (const e of secciones) {
            expect(e.datos).not.toHaveProperty('doctrineLevel');
            expect(e.datos).not.toHaveProperty('reviewStatus');
        }
    });

    it('el Catecismo Mayor (196) va en un solo lote; las referencias no se repiten', async () => {
        await cargar(['westminster-larger-catechism']);
        const rutas = escrituras.filter((e) => e.ruta.includes('/sections/')).map((e) => e.ruta);
        expect(rutas).toHaveLength(196);
        expect(new Set(rutas).size).toBe(196);
        expect(lotes).toBe(1);
    });

    it('la confesión queda «complete» con su conteo y la atribución del compendium', async () => {
        await cargar(['heidelberg-catechism']);
        const conf = escrituras.find((e) => e.ruta === 'confessions/heidelberg-catechism')!;
        expect(conf.datos).toMatchObject({ ingestStatus: 'complete', sectionCount: 129, requiredAttribution: [expect.stringMatching(/Apache-2\.0/)] });
    });

    it('el texto americano lleva la nota de cada sección cambiada; las demás, nota nula', async () => {
        await cargar(['westminster-confession-american']);
        const secciones = escrituras.filter((e) => e.ruta.includes('/sections/'));
        expect(secciones).toHaveLength(171);
        expect(secciones.find((e) => e.ruta.endsWith('/sections/23.3'))!.datos.note).toMatch(/1788/);
        expect(secciones.find((e) => e.ruta.endsWith('/sections/1.1'))!.datos.note).toBeNull();
        expect(secciones.filter((e) => e.datos.note).length).toBe(17);
    });

    it('el español de 1880 va en `es` de cada sección y la edición en la confesión; sin traducción, `es` nulo', async () => {
        await cargar(['westminster-confession-american', 'westminster-shorter-catechism', 'westminster-confession']);
        const sec = (c: string, r: string) => escrituras.find((e) => e.ruta === `confessions/${c}/sections/${r}`)!.datos;
        expect(sec('westminster-confession-american', '1.1').es).toMatchObject({ title: 'Las Sagradas Escrituras', text: expect.stringMatching(/^Aunque la luz de la naturaleza/) });
        expect(sec('westminster-confession-american', '24.4').es).toMatchObject({ note: expect.stringMatching(/1887/) });
        expect(sec('westminster-shorter-catechism', 'Q1').es).toMatchObject({ question: '¿Cuál es el fin principal del hombre?' });
        expect(sec('westminster-confession', '1.1').es).toBeNull();
        const conf = (c: string) => escrituras.find((e) => e.ruta === `confessions/${c}`)!.datos;
        expect(conf('westminster-confession-american').spanishEdition).toMatch(/Thomson/);
        expect(conf('westminster-confession').spanishEdition).toBeNull();
    });
});
