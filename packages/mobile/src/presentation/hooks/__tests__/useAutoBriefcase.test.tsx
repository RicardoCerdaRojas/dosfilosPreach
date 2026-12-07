import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { useAutoBriefcase } from '../useAutoBriefcase';
import { useConnectivityStore } from '@/presentation/state/connectivity.store';
import { useUIStore } from '@/presentation/state/ui.store';
import type { BriefcaseCandidate } from '@/core/utils/autoBriefcase';

// jest sube los mocks por encima de los imports.
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: object) => `${k}${o ? JSON.stringify(o) : ''}` }) }));
jest.mock('expo-router', () => {
    const state = { focused: true };
    return { __state: state, useIsFocused: () => state.focused };
});
jest.mock('@tanstack/react-query', () => {
    const client = { setQueryData: jest.fn(), invalidateQueries: jest.fn() };
    return { useQueryClient: () => client };
});
jest.mock('@/presentation/state/auth.store', () => ({
    useAuthStore: (select: (s: { user: { id: string } }) => unknown) => select({ user: { id: 'pastor' } }),
}));
jest.mock('@/data/offline/offlineSermons', () => ({ briefcaseVersions: jest.fn() }));
jest.mock('@/presentation/hooks/useSermonBriefcase', () => ({ saveToBriefcase: jest.fn() }));

const router = jest.requireMock('expo-router') as { __state: { focused: boolean } };
const offline = jest.requireMock('@/data/offline/offlineSermons') as { briefcaseVersions: jest.Mock<(...a: unknown[]) => Promise<Map<string, Date>>> };
const briefcase = jest.requireMock('@/presentation/hooks/useSermonBriefcase') as { saveToBriefcase: jest.Mock<(...a: unknown[]) => Promise<unknown>> };

const s = (id: string): BriefcaseCandidate => ({ id, title: `Sermón ${id}`, updatedAt: new Date('2026-12-05T10:00:00Z') });

let tree: ReactTestRenderer | null = null;
async function run(targets: BriefcaseCandidate[]) {
    function Probe() {
        useAutoBriefcase(targets);
        return null;
    }
    await act(async () => {
        tree = create(<Probe />);
    });
    // Deja correr la cadena de promesas del efecto.
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
    });
}

describe('PREPARAR SIN OLVIDOS: el guardado automático', () => {
    beforeEach(() => {
        router.__state.focused = true;
        useConnectivityStore.getState().setOffline(false);
        offline.briefcaseVersions.mockReset();
        offline.briefcaseVersions.mockResolvedValue(new Map());
        briefcase.saveToBriefcase.mockReset();
        briefcase.saveToBriefcase.mockResolvedValue({ savedAt: 'x' });
    });
    afterEach(() => {
        act(() => tree?.unmount());
        tree = null;
        useUIStore.getState().hideToast();
    });

    it('guarda los que faltan, desde el servidor, uno a la vez', async () => {
        offline.briefcaseVersions.mockResolvedValue(new Map([['b', new Date('2026-12-06T10:00:00Z')]]));
        await run([s('a'), s('b'), s('c')]);
        expect(briefcase.saveToBriefcase.mock.calls).toEqual([
            ['a', { fromServer: true }],
            ['c', { fromServer: true }],
        ]);
    });

    it('REVISIÓN: con el inicio tapado por el atril, no baja nada', async () => {
        router.__state.focused = false;
        await run([s('a')]);
        expect(offline.briefcaseVersions).not.toHaveBeenCalled();
        expect(briefcase.saveToBriefcase).not.toHaveBeenCalled();
    });

    it('sin red, no lo intenta', async () => {
        useConnectivityStore.getState().setOffline(true);
        await run([s('a')]);
        expect(briefcase.saveToBriefcase).not.toHaveBeenCalled();
    });

    it('REVISIÓN: si fallan varios, UN aviso que dice cuántos', async () => {
        briefcase.saveToBriefcase.mockRejectedValue(new Error('unavailable'));
        await run([s('a'), s('b')]);
        expect(useUIStore.getState().toast?.message).toBe('home:auto_offline_failed_many{"n":2}');
    });

    it('si falla uno, el aviso lo nombra', async () => {
        briefcase.saveToBriefcase.mockRejectedValueOnce(new Error('unavailable'));
        await run([s('a'), s('b')]);
        expect(useUIStore.getState().toast?.message).toBe('home:auto_offline_failed{"title":"Sermón a"}');
    });
});
