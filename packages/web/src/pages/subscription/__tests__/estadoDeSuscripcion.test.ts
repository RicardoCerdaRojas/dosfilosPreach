import { describe, expect, it } from 'vitest';
import { estadoDeSuscripcionEnPagina } from '../estadoDeSuscripcion';

describe('estadoDeSuscripcionEnPagina', () => {
    it('activa sin cancelar: se ofrece «Cancelar», no «Reactivar»', () => {
        expect(estadoDeSuscripcionEnPagina({ status: 'active', cancelAtPeriodEnd: false }))
            .toEqual({ activa: true, cancelaAlFinDelPeriodo: false, cancelada: false });
    });

    it('cancelada al fin del período (Stripe sigue `active`): «Reactivar» y marca de cancelada', () => {
        expect(estadoDeSuscripcionEnPagina({ status: 'active', cancelAtPeriodEnd: true }))
            .toEqual({ activa: true, cancelaAlFinDelPeriodo: true, cancelada: true });
        expect(estadoDeSuscripcionEnPagina({ status: 'trialing', cancelAtPeriodEnd: true }).cancelaAlFinDelPeriodo).toBe(true);
    });

    it('terminada: marca de cancelada, sin «Reactivar» (se vuelve por el checkout)', () => {
        expect(estadoDeSuscripcionEnPagina({ status: 'cancelled', cancelAtPeriodEnd: false }))
            .toEqual({ activa: false, cancelaAlFinDelPeriodo: false, cancelada: true });
    });

    it('terminada con `cancelAtPeriodEnd` aún marcado: no ofrece «Reactivar» (Stripe ya no puede)', () => {
        expect(estadoDeSuscripcionEnPagina({ status: 'cancelled', cancelAtPeriodEnd: true }))
            .toEqual({ activa: false, cancelaAlFinDelPeriodo: false, cancelada: true });
    });

    it('sin suscripción: nada', () => {
        expect(estadoDeSuscripcionEnPagina(undefined)).toEqual({ activa: false, cancelaAlFinDelPeriodo: false, cancelada: false });
    });
});
