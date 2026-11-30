import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: { count?: number }) => (o?.count ? `${k}:${o.count}` : k) }) }));

import { SermonDeleteImpactList } from '../SermonDeleteImpactList';

const nada = { versions: 0, hasStudy: false, isShared: false, inSeries: false, timesPreached: 0 };

describe('SermonDeleteImpactList (fase 2.6)', () => {
    it('sin nada en particular no dibuja nada', () => {
        const { container } = render(<SermonDeleteImpactList impact={nada} />);
        expect(container.innerHTML).toBe('');
    });

    it('REGRESIÓN: dice que se pierde el estudio, el enlace y lo predicado, y que las versiones quedan', () => {
        render(<SermonDeleteImpactList impact={{ versions: 2, hasStudy: true, isShared: true, inSeries: true, timesPreached: 3 }} />);
        const texto = screen.getByTestId('sermon-delete-impact').textContent!;
        for (const k of ['deleteImpact.study', 'deleteImpact.shared', 'deleteImpact.series', 'deleteImpact.preached:3', 'deleteImpact.versions:2']) {
            expect(texto).toContain(k);
        }
    });
});
