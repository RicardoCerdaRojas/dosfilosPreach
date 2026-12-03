import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Regalo del relanzamiento (fase 5, D5), botón del panel de usuarios: primero
 * la lista (sin escribir nada), el admin marca y confirma, y ve el resultado
 * de cada cuenta. Solo se regala a las marcadas.
 */
const listar = vi.fn();
const dar = vi.fn();
vi.mock('@/i18n', () => ({
    useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k} ${JSON.stringify(o)}` : k) }),
    i18n: { language: 'es' },
}));
vi.mock('@dosfilos/application', () => ({
    adminUserService: { listarRegaloDelRelanzamiento: (...a: unknown[]) => listar(...a), darRegaloDelRelanzamiento: (...a: unknown[]) => dar(...a) },
}));
const { RegaloDelRelanzamiento } = await import('../RegaloDelRelanzamiento');

const CANDIDATAS = [
    { uid: 'a', nombre: 'Juan Pérez', correo: 'juan@x.com', creada: '2026-05-01T00:00:00Z' },
    { uid: 'b', nombre: '', correo: 'ana@x.com', creada: null },
];

async function abrir() {
    render(<RegaloDelRelanzamiento />);
    fireEvent.click(screen.getByText('users.regaloDialog.boton'));
    await screen.findByText('Juan Pérez');
}

describe('RegaloDelRelanzamiento', () => {
    beforeEach(() => {
        listar.mockReset().mockResolvedValue({ candidatas: CANDIDATAS, yaRecibieron: 3 });
        dar.mockReset();
    });

    it('al abrir solo lista, con todas marcadas, y dice cuántas ya lo recibieron', async () => {
        await abrir();
        expect(listar).toHaveBeenCalledTimes(1);
        expect(dar).not.toHaveBeenCalled();
        // Sin nombre, el correo hace de nombre.
        expect(screen.getAllByText('ana@x.com', { exact: false }).length).toBeGreaterThan(0);
        expect(screen.getByText(/users.regaloDialog.yaRecibieron.*"count":3/)).toBeInTheDocument();
        expect(screen.getByText(/users.regaloDialog.confirm.*"count":2/)).toBeInTheDocument();
    });

    it('regala solo a las marcadas y muestra el resultado de cada una', async () => {
        dar.mockResolvedValue([{ uid: 'a', resultado: 'regalado', fin: '2027-01-03T15:00:00Z', correo: 'fallo' }]);
        await abrir();
        fireEvent.click(screen.getByLabelText('ana@x.com'));
        fireEvent.click(screen.getByText(/users.regaloDialog.confirm.*"count":1/));
        await waitFor(() => expect(dar).toHaveBeenCalledWith(['a']));
        expect(await screen.findByText(/users.regaloDialog.resultado.correoFallo/)).toBeInTheDocument();
        expect(screen.getByText('users.regaloDialog.close')).toBeInTheDocument();
    });

    it('sin cuentas marcadas no se puede confirmar', async () => {
        await abrir();
        fireEvent.click(screen.getByText('users.regaloDialog.ninguna'));
        expect(screen.getByText(/users.regaloDialog.confirm/).closest('button')).toBeDisabled();
    });

    it('los textos del diálogo existen en los dos idiomas', () => {
        for (const lang of ['es', 'en']) {
            const admin = JSON.parse(readFileSync(join(__dirname, `../../../i18n/locales/${lang}/admin.json`), 'utf8'));
            const r = admin.users.regaloDialog;
            for (const k of ['boton', 'title', 'description', 'loading', 'empty', 'todas', 'ninguna', 'creada', 'confirm_one', 'confirm_other', 'yaRecibieron_one', 'yaRecibieron_other', 'sending', 'cancel', 'close', 'listError', 'sendError']) {
                expect(r[k], `${lang}.${k}`).toBeTruthy();
            }
            for (const k of ['regalado', 'correoFallo', 'ya-recibio', 'no-corresponde', 'error']) expect(r.resultado[k], `${lang}.resultado.${k}`).toBeTruthy();
            expect(JSON.stringify(r)).not.toMatch(/\bIA\b|\bAI\b/);
        }
    });
});
