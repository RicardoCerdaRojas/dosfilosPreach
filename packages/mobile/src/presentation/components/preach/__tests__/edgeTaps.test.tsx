import { describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { Dimensions, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { buildReadingBlocks } from '@dosfilos/domain';

import { READING_MODES } from '@/core/theme/readingModes';
import { PreachSectionBody } from '../PreachSectionBody';

/**
 * Lote «Domingo seguro»: con el pulgar en el borde, una referencia o una cita
 * pasan página; la capa se abre solo tocando en el centro.
 */
const BODY = 'Leamos Juan 3:16 hoy [1].';
const REFERENCIA = 'Juan';
const CITA = '[1].';
const noop = () => undefined;

function render(live = true, body = BODY, collapseQuotes = false) {
    const onTapAt = jest.fn<(x: number) => void>();
    const onPressReference = jest.fn<(r: string) => void>();
    const onPressCitation = jest.fn<(o: number[]) => void>();
    const onPressApparatus = jest.fn<(text: string) => void>();
    let r!: ReactTestRenderer;
    act(() => {
        r = create(
            <PreachSectionBody
                blocks={buildReadingBlocks(body)}
                live={live}
                collapseQuotes={collapseQuotes}
                highlights={[]}
                fontSize={30}
                tokens={READING_MODES.claro}
                senseLines={false}
                face="literata"
                hangingIndent={false}
                selection={null}
                onSelectionChange={noop}
                onSelectionEnd={noop}
                onTapAt={onTapAt}
                onPressCitation={onPressCitation}
                onPressReference={onPressReference}
                onPressApparatus={onPressApparatus}
            />,
        );
    });
    const press = (word: string, pageX: number) =>
        act(() => {
            const node = r.root.findAllByType(Text).find((n) => n.props.children === word)!;
            node.props.onPress({ nativeEvent: { pageX } });
        });
    return { r, press, onTapAt, onPressReference, onPressCitation, onPressApparatus };
}

describe('DOMINGO SEGURO: el borde pasa página aunque caiga en una referencia', () => {
    const width = Dimensions.get('window').width;

    it('en el tercio derecho, tocar «Juan» o la cita pasa página', () => {
        const t = render();
        t.press(REFERENCIA, width - 4);
        t.press(CITA, width - 4);
        expect(t.onTapAt).toHaveBeenCalledTimes(2);
        expect(t.onPressReference).not.toHaveBeenCalled();
        expect(t.onPressCitation).not.toHaveBeenCalled();
        act(() => t.r.unmount());
    });

    it('REVISIÓN: sin predicar, la cita del margen se abre', () => {
        const t = render(false);
        t.press(CITA, width - 4);
        expect(t.onPressCitation).toHaveBeenCalledWith([1]);
        expect(t.onTapAt).not.toHaveBeenCalled();
        act(() => t.r.unmount());
    });

    it('REVISIÓN: una cita plegada en el costado también pasa página', () => {
        const t = render(true, '> Una cita larga de un autor.', true);
        const plegada = t.r.root.findAll((n) => n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function')[0]!;
        act(() => plegada.props.onPress({ nativeEvent: { pageX: width - 4 } }));
        expect(t.onTapAt).toHaveBeenCalledTimes(1);
        act(() => plegada.props.onPress({ nativeEvent: { pageX: width / 2 } }));
        expect(t.onPressApparatus).toHaveBeenCalledTimes(1);
        act(() => t.r.unmount());
    });

    it('en el centro, abre el versículo y la cita', () => {
        const t = render();
        t.press(REFERENCIA, width / 2);
        t.press(CITA, width / 2);
        expect(t.onPressReference).toHaveBeenCalledWith('Juan 3:16');
        expect(t.onPressCitation).toHaveBeenCalledWith([1]);
        expect(t.onTapAt).not.toHaveBeenCalled();
        act(() => t.r.unmount());
    });
});
