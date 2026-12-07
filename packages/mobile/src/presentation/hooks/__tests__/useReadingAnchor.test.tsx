import { describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { act, create } from 'react-test-renderer';
import type { PageFragment } from '@dosfilos/domain';

import type { AnchorBlock } from '@/core/utils/readingAnchor';
import { useReadingAnchor } from '../useReadingAnchor';

const blocks: AnchorBlock[] = [
    { units: [{ sourceStart: 0 }] },
    { units: [{ sourceStart: 10 }, { sourceStart: 40 }, { sourceStart: 70 }] },
    { units: [{ sourceStart: 100 }, { sourceStart: 130 }, { sourceStart: 160 }] },
];
const f = (block: number, from: number, to: number): PageFragment => ({ block, from, to });
const apaisada: PageFragment[][] = [[f(0, 0, 1), f(1, 0, 3)], [f(2, 0, 3)]];
const vertical: PageFragment[][] = [[f(0, 0, 1), f(1, 0, 1)], [f(1, 1, 3)], [f(2, 0, 2)], [f(2, 2, 3)]];

interface P {
    layoutKey: string;
    pages: PageFragment[][];
    pageIndex: number;
    setPageIndex: (n: number) => void;
    slug?: string;
    ready?: boolean;
    paged?: boolean;
}
function Sonda({ layoutKey, pages, pageIndex, setPageIndex, slug = 'a', ready = true, paged = true }: P) {
    useReadingAnchor({ paged, ready, layoutKey, slug, pages, blocks, pageIndex, safePageIndex: Math.min(pageIndex, pages.length - 1), setPageIndex });
    return null;
}

describe('DOMINGO SEGURO: rotar no hace perder el lugar', () => {
    it('apaisada p.2 → vertical: va a la página con ese texto (3); y de vuelta, a la 2 sin correrse', () => {
        const set = jest.fn<(n: number) => void>();
        let r!: ReturnType<typeof create>;
        act(() => {
            r = create(<Sonda layoutKey="ancho" pages={apaisada} pageIndex={1} setPageIndex={set} />);
        });
        act(() => r.update(<Sonda layoutKey="angosto" pages={vertical} pageIndex={1} setPageIndex={set} />));
        expect(set).toHaveBeenLastCalledWith(2);
        act(() => r.update(<Sonda layoutKey="angosto" pages={vertical} pageIndex={2} setPageIndex={set} />));
        act(() => r.update(<Sonda layoutKey="ancho" pages={apaisada} pageIndex={2} setPageIndex={set} />));
        expect(set).toHaveBeenLastCalledWith(1);
        act(() => r.unmount());
    });

    it('REVISIÓN: el ancla no se rehace al volver; girar ida y vuelta no corre una página', () => {
        // Vertical p.4 empieza en 160. Apaisada: está dentro de la p.2 (que empieza en 100).
        // Si se re-anclara en 100, de vuelta en vertical caería en la p.3.
        const set = jest.fn<(n: number) => void>();
        let r!: ReturnType<typeof create>;
        act(() => {
            r = create(<Sonda layoutKey="angosto" pages={vertical} pageIndex={3} setPageIndex={set} />);
        });
        act(() => r.update(<Sonda layoutKey="ancho" pages={apaisada} pageIndex={3} setPageIndex={set} />));
        expect(set).toHaveBeenLastCalledWith(1);
        act(() => r.update(<Sonda layoutKey="ancho" pages={apaisada} pageIndex={1} setPageIndex={set} />));
        act(() => r.update(<Sonda layoutKey="angosto" pages={vertical} pageIndex={1} setPageIndex={set} />));
        expect(set).toHaveBeenLastCalledWith(3);
        act(() => r.unmount());
    });

    it('REVISIÓN: salir a continuo (o bosquejo) olvida el ancla; al volver no salta', () => {
        const set = jest.fn<(n: number) => void>();
        let r!: ReturnType<typeof create>;
        act(() => {
            r = create(<Sonda layoutKey="ancho" pages={apaisada} pageIndex={1} setPageIndex={set} />);
        });
        act(() => r.update(<Sonda layoutKey="ancho" pages={apaisada} pageIndex={1} setPageIndex={set} paged={false} />));
        act(() => r.update(<Sonda layoutKey="angosto" pages={vertical} pageIndex={0} setPageIndex={set} />));
        expect(set).not.toHaveBeenCalled();
        act(() => r.unmount());
    });

    it('si el pastor pasa de página, el ancla es la página nueva', () => {
        const set = jest.fn<(n: number) => void>();
        let r!: ReturnType<typeof create>;
        act(() => {
            r = create(<Sonda layoutKey="ancho" pages={apaisada} pageIndex={0} setPageIndex={set} />);
        });
        act(() => r.update(<Sonda layoutKey="ancho" pages={apaisada} pageIndex={1} setPageIndex={set} />));
        act(() => r.update(<Sonda layoutKey="angosto" pages={vertical} pageIndex={1} setPageIndex={set} />));
        expect(set).toHaveBeenLastCalledWith(2);
        act(() => r.unmount());
    });

    it('otro movimiento no hereda el ancla; midiendo no hace nada', () => {
        const set = jest.fn<(n: number) => void>();
        let r!: ReturnType<typeof create>;
        act(() => {
            r = create(<Sonda layoutKey="ancho" pages={apaisada} pageIndex={1} setPageIndex={set} />);
        });
        act(() => r.update(<Sonda layoutKey="angosto" pages={vertical} pageIndex={1} setPageIndex={set} ready={false} />));
        act(() => r.update(<Sonda layoutKey="angosto" pages={vertical} pageIndex={0} setPageIndex={set} slug="b" />));
        expect(set).not.toHaveBeenCalled();
        act(() => r.unmount());
    });
});
