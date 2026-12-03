import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

const sincronizar = vi.fn();
let suplantando = false;
vi.mock('@dosfilos/application', () => ({ avisosDeCuentaService: { sincronizarZonaHoraria: (...a: unknown[]) => sincronizar(...a) } }));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'pastor' } }) }));
vi.mock('@/hooks/useImpersonation', () => ({ useImpersonation: () => ({ isImpersonating: suplantando }) }));

const { SincronizarZonaHoraria, zonaDelNavegador } = await import('../ZonaHoraria');

describe('zona horaria para los correos (fase 3)', () => {
    beforeEach(() => { sincronizar.mockReset().mockResolvedValue(true); suplantando = false; });

    it('guarda la zona del navegador del pastor', () => {
        render(<SincronizarZonaHoraria />);
        expect(sincronizar).toHaveBeenCalledWith('pastor', zonaDelNavegador());
    });

    it('entrando como el pastor, no escribe la zona del admin', () => {
        suplantando = true;
        render(<SincronizarZonaHoraria />);
        expect(sincronizar).not.toHaveBeenCalled();
    });
});
