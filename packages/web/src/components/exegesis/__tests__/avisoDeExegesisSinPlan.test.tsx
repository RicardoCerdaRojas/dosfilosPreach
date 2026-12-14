import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { vistaDeCuenta, computeExegesisQuotaState, type ProcessingBalance } from '@dosfilos/domain';

/**
 * El aviso de Exégesis cuando el plan no la trae (revisión del fundador como
 * cuenta esencial, 2026-12-14): era una tarjeta roja «upgrade requerido».
 * En el esencial es una pausa; en Personal, algo que no viene incluido.
 */

vi.mock('@/i18n', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'es' } }) }));
let cuenta: Record<string, unknown> | null = {};
vi.mock('@/hooks/useSubscription', () => ({ useSubscription: () => ({ vista: cuenta === null ? null : vistaDeCuenta(cuenta, new Date()), subscription: null }) }));
let saldo: Partial<ProcessingBalance> = {};
vi.mock('@/hooks/exegesis/useExegesisQuota', () => ({ useExegesisQuota: () => computeExegesisQuotaState(saldo as ProcessingBalance) }));
vi.mock('@/context/firebase-context', () => ({ useFirebase: () => ({ user: { uid: 'u1' } }) }));
vi.mock('@dosfilos/application', () => ({ fireExegesisPricingEvent: () => undefined }));

const { ExegesisQuotaBadge } = await import('../ExegesisQuotaBadge');

const ESENCIAL = { trial: { fin: new Date(Date.now() - 864e5) } };
const PERSONAL = { subscription: { planId: 'basic', status: 'active', id: 'sub_1', currentPeriodEnd: new Date(Date.now() + 9 * 864e5) } };
const PRO = { subscription: { planId: 'pro', status: 'active', id: 'sub_2', currentPeriodEnd: new Date(Date.now() + 9 * 864e5) } };

const tarjeta = () => render(
    <MemoryRouter initialEntries={['/x']}>
        <Routes>
            <Route path="/x" element={<ExegesisQuotaBadge variant="banner" />} />
            <Route path="/dashboard/subscription" element={<p>planes</p>} />
        </Routes>
    </MemoryRouter>,
).container.querySelector('button')!;

describe('aviso de Exégesis sin el módulo en el plan', () => {
    beforeEach(() => { saldo = {}; });

    it('acceso esencial: «en pausa», sobrio, nunca rojo', () => {
        cuenta = ESENCIAL;
        const b = tarjeta();
        expect(screen.getByText('quota.badge.pausadaTitle')).toBeTruthy();
        expect(screen.getByText('quota.badge.pausadaHint')).toBeTruthy();
        expect(screen.queryByText('quota.badge.noAccessTitle')).toBeNull();
        expect(b.className).toContain('bg-primary/5');
        expect(b.className).not.toContain('destructive');
        // AA: el gris atenuado sobre el tinte no llega a 4,5:1.
        expect(screen.getByText('quota.badge.pausadaHint').className).not.toContain('text-muted-foreground');
    });

    it('al tocarla abre el diálogo de pausa, no el de cuota', () => {
        cuenta = ESENCIAL;
        fireEvent.click(tarjeta());
        expect(screen.getByTestId('funcion-pausada')).toBeTruthy();
    });

    it('mientras no llega la cuenta no muestra nada (no cambia de tono al cargar)', () => {
        cuenta = null;
        const { container } = render(<MemoryRouter><ExegesisQuotaBadge variant="banner" /></MemoryRouter>);
        expect(container.textContent).toBe('');
    });

    it('acceso esencial que gastó en la prueba: sigue siendo pausa, no «cuota agotada, compra un pack»', () => {
        cuenta = ESENCIAL;
        saldo = { exegesisSpentTotalUsd: 3.2 };
        const b = tarjeta();
        expect(screen.getByText('quota.badge.pausadaTitle')).toBeTruthy();
        expect(screen.queryByText('quota.badge.hardCapHint')).toBeNull();
        expect(b.className).not.toContain('destructive');
    });

    it('acceso esencial con un paquete comprado: muestra su saldo', () => {
        cuenta = ESENCIAL;
        saldo = { packExegesisUsd: 9, exegesisUsdAvailable: 9 };
        tarjeta();
        expect(screen.getByText('quota.badge.bannerTitle')).toBeTruthy();
        expect(screen.queryByText('quota.badge.pausadaTitle')).toBeNull();
    });

    it('plan Personal: «incluido en Pro y Equipo», sobrio', () => {
        cuenta = PERSONAL;
        const b = tarjeta();
        expect(screen.getByText('quota.badge.noAccessTitle')).toBeTruthy();
        expect(screen.queryByText('quota.badge.pausadaTitle')).toBeNull();
        expect(b.className).toContain('bg-primary/5');
    });

    it('Personal que gastó antes con otro plan: «no incluido», no «cuota agotada este ciclo»', () => {
        cuenta = PERSONAL;
        saldo = { exegesisSpentTotalUsd: 4 };
        const b = tarjeta();
        expect(screen.getByText('quota.badge.noAccessTitle')).toBeTruthy();
        expect(screen.queryByText('quota.badge.hardCapHint')).toBeNull();
        expect(b.className).not.toContain('destructive');
    });

    it('Personal: «Cambiar a Pro» lleva a los planes aunque la pantalla no pase destino', () => {
        cuenta = PERSONAL;
        fireEvent.click(tarjeta());
        fireEvent.click(screen.getByRole('button', { name: /quota.outOfCredits.upgradeCta/ }));
        expect(screen.getByText('planes')).toBeTruthy();
    });

    it('Pro que agotó su saldo sigue en rojo: eso sí es un tope', () => {
        cuenta = PRO;
        saldo = { exegesisSpentTotalUsd: 6 };
        const b = tarjeta();
        expect(screen.getByText('quota.badge.hardCapHint')).toBeTruthy();
        expect(b.className).toContain('destructive');
    });

    it('la etiqueta corta del encabezado dice «En pausa» en el esencial', () => {
        cuenta = ESENCIAL;
        render(<MemoryRouter><ExegesisQuotaBadge /></MemoryRouter>);
        expect(screen.getByText('quota.badge.compactPausada')).toBeTruthy();
    });
});

describe('textos del aviso (es)', () => {
    it('sin «upgrade», «bucket» ni «IA»', async () => {
        const es = (await import('@/i18n/locales/es/exegesis.json')).default as { quota: { badge: Record<string, string>; outOfCredits: Record<string, string> } };
        const todos = [...Object.values(es.quota.badge), ...Object.values(es.quota.outOfCredits)].join(' ');
        expect(todos).not.toMatch(/upgrade|bucket|\bIA\b/i);
        expect(es.quota.outOfCredits.noAccessPackHint?.startsWith('¿')).toBe(true);
    });
});
