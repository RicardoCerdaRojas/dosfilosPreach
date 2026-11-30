import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SermonEntity } from '@dosfilos/domain';

const m = vi.hoisted(() => ({ setScheduledDate: vi.fn(), updateSermon: vi.fn() }));
vi.mock('@dosfilos/application', () => ({
    sermonService: { setScheduledDate: m.setScheduledDate, updateSermon: m.updateSermon },
    facultyService: {},
}));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'u1' } }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { useSermonSchedule } from '../use-sermons';

const abierto = SermonEntity.create({ id: 's1', userId: 'u1', title: 'El Dios que persigue', content: 'Texto del sermón', status: 'draft', updatedAt: new Date(2026, 10, 1) } as never);

beforeEach(() => {
    m.setScheduledDate.mockReset().mockResolvedValue(undefined);
    m.updateSermon.mockReset();
});

describe('fecha de predicación — solo ese campo (revisión adversarial, fase 3)', () => {
    it('REGRESIÓN: no relee el sermón abierto (no mueve la base de conflictos del editor) y no reescribe el sermón', async () => {
        const qc = new QueryClient();
        qc.setQueryData(['sermon', 's1'], abierto);
        const invalidar = vi.spyOn(qc, 'invalidateQueries');
        const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
        const { result } = renderHook(() => useSermonSchedule(), { wrapper });

        await act(() => result.current.save('s1', '2026-12-06'));

        // Un solo campo, a medianoche local, sin pasar por updateSermon.
        expect(m.updateSermon).not.toHaveBeenCalled();
        const [id, fecha] = m.setScheduledDate.mock.calls[0]!;
        expect(id).toBe('s1');
        expect([fecha.getFullYear(), fecha.getMonth(), fecha.getDate(), fecha.getHours()]).toEqual([2026, 11, 6, 0]);

        // El sermón abierto recibe la fecha en la caché; nada más cambia.
        const enCache = qc.getQueryData<SermonEntity>(['sermon', 's1'])!;
        expect(enCache).toBeInstanceOf(SermonEntity);
        expect(enCache.scheduledDate?.getDate()).toBe(6);
        expect(enCache.content).toBe('Texto del sermón');
        expect(enCache.updatedAt).toEqual(abierto.updatedAt);
        expect(abierto.scheduledDate).toBeUndefined();

        // Solo la lista se marca vieja.
        expect(invalidar).toHaveBeenCalledWith({ queryKey: ['sermons'] });
        expect(invalidar).not.toHaveBeenCalledWith({ queryKey: ['sermon'] });
    });

    it('quitar la fecha manda null', async () => {
        const qc = new QueryClient();
        qc.setQueryData(['sermon', 's1'], abierto.update({ scheduledDate: new Date(2026, 11, 6) }));
        const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
        const { result } = renderHook(() => useSermonSchedule(), { wrapper });
        await act(() => result.current.save('s1', null));
        expect(m.setScheduledDate).toHaveBeenCalledWith('s1', null);
        expect(qc.getQueryData<SermonEntity>(['sermon', 's1'])!.scheduledDate).toBeUndefined();
    });
});
