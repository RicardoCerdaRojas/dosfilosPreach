import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PLAN_CONFIGS } from '@dosfilos/domain';
import { MARKETING_PLANS } from '../../../landing/src/config/plans';
import { PRECIO_MENSUAL_USD } from '../../../functions/src/billing/preciosDeLosPlanes';

/**
 * Relanzamiento, fase 5: precios y prueba, una sola verdad.
 *
 * El landing decía Personal 9,99 y Equipo 24,99 (producción: 9 y 44,99),
 * ofrecía un plan «Free» y una prueba «con tarjeta que se cobra sola» cuando
 * el registro ya daba 30 días sin tarjeta. Tres copias de los precios (landing
 * estático, dominio, métricas del admin) se comparan aquí con lo leído en
 * `plans/` de producción el 2026-12-03.
 */
const PRODUCCION = { basic: 9, pro: 14.99, team: 44.99 } as const;
const RAIZ = join(__dirname, '../../../..');

function archivos(dir: string, ext: RegExp): string[] {
    return readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) return n === 'node_modules' || n === 'dist' ? [] : archivos(p, ext);
        return ext.test(n) ? [p] : [];
    });
}

describe('los precios coinciden con producción en las tres copias', () => {
    it.each(Object.entries(PRODUCCION))('%s cuesta %s al mes', (id, precio) => {
        expect(MARKETING_PLANS.find((p) => p.id === id)?.priceMonthly).toBe(precio);
        expect(PLAN_CONFIGS[id]?.priceMonthly).toBe(precio);
        expect(PRECIO_MENSUAL_USD[id as keyof typeof PRECIO_MENSUAL_USD]).toBe(precio);
    });

    it('el landing solo muestra planes pagados', () => {
        expect(MARKETING_PLANS.map((p) => p.id).sort()).toEqual(['basic', 'pro', 'team']);
        expect(MARKETING_PLANS.every((p) => p.priceMonthly > 0)).toBe(true);
    });

    it('Equipo no promete varios usuarios (no existe en el producto)', () => {
        const team = MARKETING_PLANS.find((p) => p.id === 'team')!;
        const texto = JSON.stringify(team).toLowerCase() + PLAN_CONFIGS.team!.description.toLowerCase();
        expect(texto).not.toMatch(/multi|miembro|member|usuarios|equipos pastorales/);
    });

    it('ningún plan del landing nombra la IA (D8)', () => {
        expect(JSON.stringify(MARKETING_PLANS)).not.toMatch(/\bIA\b|\bAI\b|AI-powered/);
    });
});

describe('sin plan gratuito: la prueba de 30 días es para todos', () => {
    const landing = (lang: 'es' | 'en') =>
        JSON.parse(readFileSync(join(__dirname, `../i18n/locales/${lang}/landing.json`), 'utf8'));

    it.each(['es', 'en'] as const)('%s: los llamados ofrecen la prueba, no «gratis»', (lang) => {
        const l = landing(lang);
        for (const texto of [l.nav.startFree, l.hero.ctaPrimary, l.hero.noCommitment, l.pricing.ctaLabel, l.pricing.subtitle, l.finalCta.cta, l.finalCta.disclaimer]) {
            expect(texto).not.toMatch(/gratis|free/i);
        }
        expect(l.pricing.freeTier).toBeUndefined();
        expect(l.pricing.esencial.body).toMatch(/20/);
    });

    it.each(['es', 'en'] as const)('%s: el FAQ dice que al terminar no se cobra nada', (lang) => {
        const faq = landing(lang).faq.items as Array<{ q: string; a: string }>;
        const prueba = faq.find((f) => /30/.test(f.q))!;
        expect(prueba.a).toMatch(lang === 'es' ? /No se cobra nada/ : /Nothing is charged/);
        expect(prueba.a).not.toMatch(/automáticamente|automatically/);
    });

    it('ningún enlace lleva a registrarse en el plan «free»', () => {
        const fuentes = [
            ...archivos(join(RAIZ, 'packages/landing/src'), /\.(astro|tsx?)$/),
            ...archivos(join(RAIZ, 'packages/web/src'), /\.tsx?$/),
        ].filter((f) => !f.includes('__tests__'));
        const conFree = fuentes.filter((f) => /register\?plan=free/.test(readFileSync(f, 'utf8')));
        expect(conFree).toEqual([]);
    });
});

describe('script que corrige los textos de los planes en producción', () => {
    it('ningún texto nuevo nombra la IA ni promete varios usuarios', () => {
        // Se lee como texto: importarlo arrastra el tsconfig de la raíz (Expo).
        const script = readFileSync(join(RAIZ, 'scripts/billing/corregir-textos-de-planes.ts'), 'utf8');
        const nuevos = [...script.matchAll(/^\s*\['[^']*', '([^']*)'\],$/gm)].map((m) => m[1]!);
        expect(nuevos.length).toBeGreaterThanOrEqual(7);
        for (const nuevo of nuevos) expect(nuevo).not.toMatch(/\bIA\b|\bAI\b|multi|Popular/i);
    });
});
