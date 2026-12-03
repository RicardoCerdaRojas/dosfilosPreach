import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// `@react-email/render` se resuelve desde la raíz (React 18) y estas plantillas
// usan el React 19 de functions; en producción no se mezclan. Aquí basta el
// HTML: se renderiza con el react-dom del paquete.
const render = async (el: ReactElement) => renderToStaticMarkup(el);
import { ENLACE_DE_PREFERENCIAS } from '../firmaDeCorreo';
import { CLAVES_DEL_CICLO } from '../ciclo/calendario';
import { CorreoDelCiclo, IMAGENES_PUBLICADAS } from '../templates/ciclo/CorreoDelCiclo';
import { WelcomeEmail } from '../templates/WelcomeEmail';
import { Day1ErrorEmail } from '../templates/leadMagnetNurture/Day1ErrorEmail';
import { Day3PickBookEmail } from '../templates/leadMagnetNurture/Day3PickBookEmail';
import { Day5WorkflowEmail } from '../templates/leadMagnetNurture/Day5WorkflowEmail';
import { Day7TrialEmail } from '../templates/leadMagnetNurture/Day7TrialEmail';
import { getPaymentFailedTemplate } from '../templates/paymentFailed';
import { getQuotaWarningTemplate } from '../templates/quotaWarning';
import { getEmailVerificationTemplate } from '../templates/emailVerification';

const SRC = fileURLToPath(new URL('../../', import.meta.url));

function archivos(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) return n === '__tests__' || n === 'node_modules' ? [] : archivos(p);
        return /\.(ts|tsx)$/.test(n) ? [p] : [];
    });
}

describe('un solo envío (fase 3, defecto 8)', () => {
    it('nadie llama a Resend fuera de enviarCorreo (ni con un cliente propio)', () => {
        const sueltos = archivos(SRC)
            .filter((f) => /\.emails\.send\(|new Resend\(/.test(readFileSync(f, 'utf8')))
            .map((f) => relative(SRC, f));
        expect(sueltos.sort()).toEqual(['emails/enviarCorreo.ts', 'emails/resendClient.ts'].filter((f) => sueltos.includes(f)).sort());
        expect(sueltos).toContain('emails/enviarCorreo.ts');
    });

    it('ningún pie lleva a Ajustes ni a una /unsubscribe que no existe', () => {
        const malos = archivos(join(SRC, 'emails')).concat(archivos(join(SRC, 'leads')))
            .filter((f) => /\/settings">|\/unsubscribe/.test(readFileSync(f, 'utf8')))
            .map((f) => relative(SRC, f));
        expect(malos).toEqual([]);
    });
});

const NOMBRA_LA_IA = /\b(IA|AI|inteligencia artificial|artificial intelligence|LLM|GPT|Gemini|Claude)\b/;
const texto = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');

describe('lo que lee el pastor (D8 y baja real)', () => {
    const casos: Array<[string, () => Promise<string> | string]> = [];
    for (const locale of ['es', 'en'] as const) {
        for (const clave of CLAVES_DEL_CICLO) {
            casos.push([`ciclo ${clave} ${locale}`, () => render(CorreoDelCiclo({
                clave, datos: { nombre: 'Juan', locale, fechaFin: '31 de diciembre', precios: [{ nombre: 'Pro', mensual: 14.99 }] },
            }))]);
        }
        casos.push([`bienvenida verificación ${locale}`, () => render(WelcomeEmail({ name: 'Juan', locale, verifyEmailUrl: 'https://x/v', dashboardUrl: 'https://x/d' }))]);
        casos.push([`bienvenida Google ${locale}`, () => render(WelcomeEmail({ name: 'Juan', locale, dashboardUrl: 'https://x/d' }))]);
        casos.push([`manual día 1 ${locale}`, () => render(Day1ErrorEmail({ name: 'Juan', locale }))]);
        casos.push([`manual día 3 ${locale}`, () => render(Day3PickBookEmail({ name: 'Juan', locale }))]);
        casos.push([`manual día 5 ${locale}`, () => render(Day5WorkflowEmail({ name: 'Juan', locale }))]);
        casos.push([`manual día 7 ${locale}`, () => render(Day7TrialEmail({ name: 'Juan', locale }))]);
        casos.push([`pago fallido ${locale}`, () => getPaymentFailedTemplate('Juan', 'https://x/d', locale)]);
        casos.push([`cuota ${locale}`, () => getQuotaWarningTemplate('Juan', 'warning' as never, 80, 100, 'https://x/d', locale)]);
        casos.push([`verificación ${locale}`, () => getEmailVerificationTemplate('Juan', 'https://x/v', 'https://x/d', locale)]);
    }

    it.each(casos)('%s: lleva el enlace de preferencias y no nombra la IA', async (_n, hacer) => {
        const html = await hacer();
        expect(html).toContain(ENLACE_DE_PREFERENCIAS);
        expect(texto(html)).not.toMatch(NOMBRA_LA_IA);
    });

    it('cada captura que el correo enlaza existe en la app (nunca una imagen rota)', async () => {
        const publicas = join(SRC, '../../web/public/correo');
        expect(IMAGENES_PUBLICADAS.size).toBeGreaterThan(0);
        for (const archivo of IMAGENES_PUBLICADAS) {
            expect(existsSync(join(publicas, `${archivo}.png`)), archivo).toBe(true);
        }
        for (const clave of ['dia2', 'dia5', 'dia7', 'dia10', 'faltan7', 'manana', 'esencial'] as const) {
            const html = await render(CorreoDelCiclo({ clave, datos: { nombre: 'Juan', locale: 'es', fechaFin: 'x', precios: [] } }));
            for (const [, archivo] of html.matchAll(/\/correo\/([\w-]+)\.png/g)) {
                expect(existsSync(join(publicas, `${archivo}.png`)), `${clave}: ${archivo}`).toBe(true);
            }
        }
        const dia2 = await render(CorreoDelCiclo({ clave: 'dia2', datos: { nombre: 'Juan', locale: 'es', fechaFin: 'x', precios: [] } }));
        expect(dia2).toContain('/correo/biblioteca.png');
    });

    it('los avisos del fin de la prueba no prometen un cobro automático', async () => {
        for (const clave of ['faltan7', 'manana', 'esencial'] as const) {
            const html = texto(await render(CorreoDelCiclo({ clave, datos: { nombre: 'Juan', locale: 'es', fechaFin: '31 de diciembre', precios: [] } })));
            expect(html).not.toMatch(/se (te )?cobrar|cobraremos|renovar[áa] autom/i);
        }
    });
});
