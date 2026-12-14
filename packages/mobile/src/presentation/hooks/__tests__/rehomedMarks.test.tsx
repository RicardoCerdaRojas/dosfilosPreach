import { afterEach, describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { buildAnnotationAnchor } from '@dosfilos/domain';

import { usePreachHighlights } from '../usePreachHighlights';
import { useInkNotes } from '../useInkNotes';

jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('@/data/repositories/annotation.repository.impl', () => {
    const repo = {
        list: jest.fn(async () => [] as unknown[]),
        listGlyphs: jest.fn(async () => [] as unknown[]),
        listInk: jest.fn(async () => [] as unknown[]),
    };
    return { AnnotationRepositoryImpl: jest.fn(() => repo), __repo: repo };
});
const repo = (jest.requireMock('@/data/repositories/annotation.repository.impl') as { __repo: Record<string, jest.Mock<(id: string) => Promise<unknown[]>>> })
    .__repo;

/**
 * Un sermón escrito en blanco desde `###`: antes de 2026-12-13 era un solo
 * bloque (`preambulo`) y sus marcas se guardaron así. Ahora tiene movimientos.
 */
const HUIDA = { slug: 'huida', title: 'La huida', body: 'Jonás huyó a Tarsis. Dios no lo soltó.' };
const TORMENTA = { slug: 'tormenta', title: 'La tormenta', body: 'Jehová hizo levantar un gran viento contra Jonás.' };
const ANTES = `### La huida\n\n${HUIDA.body}\n\n### La tormenta\n\n${TORMENTA.body}`;
const vieja = (texto: string, extra: object) => {
    const at = ANTES.indexOf(texto);
    return { ...buildAnnotationAnchor('preambulo', ANTES, at, at + texto.length), createdAt: new Date(), updatedAt: new Date(), updatedBy: 'mobile', ...extra };
};

type Highlights = ReturnType<typeof usePreachHighlights>;
type Ink = ReturnType<typeof useInkNotes>;
type Seccion = typeof HUIDA;

/** El sermón entero son los dos movimientos; la vista, los que se pasen. */
function SondaMarcas({ view, onApi }: { view: Seccion[]; onApi: (api: Highlights) => void }) {
    onApi(usePreachHighlights('s1', view, false, [HUIDA, TORMENTA]));
    return null;
}

function SondaTinta({ onApi }: { onApi: (api: Ink) => void }) {
    onApi(useInkNotes('s1', [{ section: TORMENTA, sentenceStarts: [0] }], 'k', 'tormenta', [HUIDA, TORMENTA]));
    return null;
}

const flush = () =>
    act(async () => {
        for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    });

let client: QueryClient;
let renderer: ReactTestRenderer;
async function montar(node: React.ReactElement) {
    client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    act(() => {
        renderer = create(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
    });
    await flush();
}
afterEach(() => {
    act(() => renderer.unmount());
    client.clear();
});

describe('marcas guardadas en un movimiento que ya no existe', () => {
    it('el resaltado y el glifo aparecen en el movimiento donde está su texto', async () => {
        repo.list!.mockResolvedValueOnce([vieja('gran viento', { id: 'h1', type: 'highlight', color: 'yellow' })]);
        repo.listGlyphs!.mockResolvedValueOnce([vieja('Dios', { id: 'g1', type: 'glyph', glyph: 'pause' })]);
        let api!: Highlights;
        await montar(<SondaMarcas view={[HUIDA, TORMENTA]} onApi={(a) => (api = a)} />);
        const at = TORMENTA.body.indexOf('gran viento');
        expect(api.highlightsBySlug.tormenta).toEqual([expect.objectContaining({ id: 'h1', start: at, end: at + 'gran viento'.length })]);
        expect(api.glyphsBySlug.huida).toEqual([{ id: 'g1', glyph: 'pause', start: HUIDA.body.indexOf('Dios') }]);
    });

    it('en una página, la marca de OTRO movimiento que existe no se muda a una palabra repetida de la vista', async () => {
        // «Jonás» está en los dos movimientos; la marca es del primero.
        repo.list!.mockResolvedValueOnce([{ ...vieja('Jonás huyó', { id: 'h2', type: 'highlight', color: 'green' }), sectionSlug: 'huida', offset: 0, length: 5, exact: 'Jonás', prefix: '', suffix: ' huyó a Tarsis.' }]);
        let api!: Highlights;
        await montar(<SondaMarcas view={[TORMENTA]} onApi={(a) => (api = a)} />);
        expect(api.highlightsBySlug.tormenta ?? []).toEqual([]);
    });

    it('la tinta se dibuja en el movimiento donde está su texto', async () => {
        repo.listInk!.mockResolvedValueOnce([vieja('Jehová hizo', { id: 'n1', type: 'ink', strokes: [] })]);
        let api!: Ink;
        await montar(<SondaTinta onApi={(a) => (api = a)} />);
        expect(api.notes.map((n) => [n.id, n.sectionSlug, n.offset])).toEqual([['n1', 'tormenta', 0]]);
    });
});
