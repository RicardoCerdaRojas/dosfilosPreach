import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Fase 0 del plan Equipo (2026-12-04): lo propio y lo de la plataforma se piden
 * por separado, porque la regla de un fragmento de la plataforma mira su libro.
 */
const respuestas = new Map<string, unknown>();
const pedidas: string[] = [];
vi.mock('firebase/firestore', () => ({
    getDocs: async (q: { dueno: string }) => {
        pedidas.push(q.dueno);
        const r = respuestas.get(q.dueno);
        if (r instanceof Error) throw r;
        const docs = (r as string[] | undefined) ?? [];
        return { empty: docs.length === 0, docs: docs.map((id) => ({ id })) };
    },
}));
vi.mock('../../config/firebase', () => ({ auth: { currentUser: { uid: 'pastor' } } }));

const { fragmentosDeUnLibro } = await import('../duenioDeFragmentos');
const armar = (dueno: string) => ({ dueno }) as never;
const denegado = () => Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });

beforeEach(() => { respuestas.clear(); pedidas.length = 0; });

describe('fragmentosDeUnLibro', () => {
    it('un libro propio: una sola consulta, sin tocar la plataforma', async () => {
        respuestas.set('pastor', ['f1', 'f2']);
        expect((await fragmentosDeUnLibro(armar)).map((d) => d.id)).toEqual(['f1', 'f2']);
        expect(pedidas).toEqual(['pastor']);
    });

    it('un libro de la plataforma citable: lo propio vacío, después la plataforma', async () => {
        respuestas.set('__system__', ['jfb1']);
        expect((await fragmentosDeUnLibro(armar)).map((d) => d.id)).toEqual(['jfb1']);
        expect(pedidas).toEqual(['pastor', '__system__']);
    });

    it('un libro protegido o ajeno: la regla rechaza y se toma como vacío', async () => {
        respuestas.set('__system__', denegado());
        expect(await fragmentosDeUnLibro(armar)).toEqual([]);
    });

    it('otro error no se esconde', async () => {
        respuestas.set('__system__', new Error('sin red'));
        await expect(fragmentosDeUnLibro(armar)).rejects.toThrow('sin red');
        respuestas.set('pastor', new Error('sin red'));
        await expect(fragmentosDeUnLibro(armar)).rejects.toThrow('sin red');
    });
});

describe('fragmentosDeLaPlataforma', () => {
    it('va directo a la plataforma, y un rechazo es vacío', async () => {
        const { fragmentosDeLaPlataforma } = await import('../duenioDeFragmentos');
        respuestas.set('__system__', ['jfb1']);
        expect((await fragmentosDeLaPlataforma(armar)).map((d) => d.id)).toEqual(['jfb1']);
        expect(pedidas).toEqual(['__system__']);
        respuestas.set('__system__', denegado());
        expect(await fragmentosDeLaPlataforma(armar)).toEqual([]);
    });
});
