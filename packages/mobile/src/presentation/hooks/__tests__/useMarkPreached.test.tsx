import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { useMarkPreached } from '../useMarkPreached';
import { useUIStore } from '@/presentation/state/ui.store';

// jest sube los mocks por encima de los imports.
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@/presentation/hooks/useSermons', () => {
    const add = jest.fn();
    const remove = jest.fn();
    return { __add: add, __remove: remove, usePreachingLogMutations: () => ({ add: { mutate: add }, remove: { mutate: remove } }) };
});

const mocks = jest.requireMock('@/presentation/hooks/useSermons') as { __add: jest.Mock; __remove: jest.Mock };
const DOMINGO = new Date(2026, 11, 6, 12);

let tree: ReactTestRenderer | null = null;
function hook() {
    let mark!: ReturnType<typeof useMarkPreached>;
    function Probe() {
        mark = useMarkPreached();
        return null;
    }
    act(() => {
        tree = create(<Probe />);
    });
    return mark;
}

describe('«Ya la prediqué» y el «Sí» del inicio', () => {
    beforeEach(() => {
        mocks.__add.mockClear();
        mocks.__remove.mockClear();
    });
    afterEach(() => {
        act(() => tree?.unmount());
        tree = null;
        useUIStore.getState().hideToast();
    });

    it('REVISIÓN: un doble toque registra UNA predicación, no dos', () => {
        const mark = hook();
        act(() => {
            mark('doble', DOMINGO);
            mark('doble', DOMINGO);
        });
        expect(mocks.__add).toHaveBeenCalledTimes(1);
        expect(mocks.__add).toHaveBeenCalledWith({ id: 'doble', log: { date: DOMINGO, location: '', durationMinutes: 0 } });
    });

    it('otro sermón no queda bloqueado', () => {
        const mark = hook();
        act(() => {
            mark('uno', DOMINGO);
            mark('otro', DOMINGO);
        });
        expect(mocks.__add).toHaveBeenCalledTimes(2);
    });

    it('«Deshacer» quita el mismo registro y deja volver a marcar en el acto', () => {
        const mark = hook();
        act(() => mark('deshecho', DOMINGO));
        const undo = useUIStore.getState().toast?.action;
        expect(undo?.label).toBe('common:undo');
        act(() => undo?.onPress());
        expect(mocks.__remove).toHaveBeenCalledWith({ id: 'deshecho', log: { date: DOMINGO, location: '', durationMinutes: 0 } });
        act(() => mark('deshecho', DOMINGO));
        expect(mocks.__add).toHaveBeenCalledTimes(2);
    });
});
