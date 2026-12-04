import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Relanzamiento, fase 5: el landing muestra capturas reales, no maquetas, y la
 * imagen que se ve al compartir el enlace es la nueva (la vieja, de 2025,
 * decía «4.8/5», «10+ pastores» y «La IA te entrena»).
 */
const LANDING = join(__dirname, '../../../landing');
const WEB = join(__dirname, '../..');

function archivos(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? archivos(p) : /\.(astro|tsx?)$/.test(n) ? [p] : [];
    });
}

/** Ancho y alto de un PNG, de su cabecera IHDR. */
function medidas(png: string): [number, number] {
    const b = readFileSync(png);
    expect(b.subarray(1, 4).toString()).toBe('PNG');
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

describe('capturas del landing', () => {
    const fuentes = archivos(join(LANDING, 'src')).map((f) => [f, readFileSync(f, 'utf8')] as const);

    it('cada captura que el landing usa existe, y declara sus medidas reales', () => {
        const usos = fuentes.flatMap(([f, c]) =>
            [...c.matchAll(/src="\/capturas\/([\w-]+\.png)"[\s\S]*?ancho=\{(\d+)\}\s*alto=\{(\d+)\}/g)].map((m) => ({ f, archivo: m[1]!, ancho: Number(m[2]), alto: Number(m[3]) })));
        expect(usos.length).toBeGreaterThanOrEqual(6);
        for (const u of usos) {
            const ruta = join(LANDING, 'public/capturas', u.archivo);
            expect(existsSync(ruta), u.archivo).toBe(true);
            expect(medidas(ruta), u.archivo).toEqual([u.ancho, u.alto]);
        }
    });

    it('cada captura tiene texto alternativo y leyenda en los dos idiomas', () => {
        for (const lang of ['es', 'en']) {
            const capturas = JSON.parse(readFileSync(join(WEB, `src/i18n/locales/${lang}/landing.json`), 'utf8')).capturas;
            for (const k of ['hero', 'biblioteca', 'idiomas', 'sermones', 'impreso', 'predicar']) {
                expect(capturas[k]?.alt, `${lang}.${k}.alt`).toBeTruthy();
                expect(capturas[k]?.leyenda, `${lang}.${k}.leyenda`).toBeTruthy();
            }
        }
    });

    it('las maquetas reemplazadas no vuelven (solo queda la de tutores)', () => {
        const mocks = readdirSync(join(LANDING, 'src/components/mocks'));
        expect(mocks).toEqual(['TutorsMock.tsx']);
        expect(fuentes.some(([, c]) => /HeroCarousel|LanguageMockCarousel/.test(c))).toBe(false);
    });
});

describe('pestañas del hero (fundador, 2026-12-04)', () => {
    const hero = readFileSync(join(LANDING, 'src/components/HeroCapturas.astro'), 'utf8');

    it('tres pestañas, una por promesa del subtítulo, y abre en «Biblioteca»', () => {
        expect(readFileSync(join(LANDING, 'src/components/Hero.astro'), 'utf8')).toMatch(/<HeroCapturas lang=\{lang\} \/>/);
        expect(hero).toMatch(/role="tablist"/);
        expect([...hero.matchAll(/clave: '(\w+)'/g)].map((m) => m[1])).toEqual(['biblioteca', 'idiomas', 'sermones']);
        // La primera elegida y con prioridad de carga; las otras dos, fuera del foco.
        expect(hero).toMatch(/aria-selected=\{i === 0 \? 'true' : 'false'\}/);
        expect(hero.match(/role="tabpanel"/g)).toHaveLength(3);
        expect(hero.match(/data-inactivo inert/g)).toHaveLength(2);
        expect(hero.match(/\bprioridad\b/g)).toHaveLength(1);
    });

    it('nunca cambian solas: no es un carrusel', () => {
        expect(hero).not.toMatch(/setInterval|setTimeout|autoplay/i);
    });

    it('los nombres de las pestañas existen en los dos idiomas, sin «IA»', () => {
        for (const lang of ['es', 'en']) {
            const p = JSON.parse(readFileSync(join(WEB, `src/i18n/locales/${lang}/landing.json`), 'utf8')).hero.pestanas;
            for (const k of ['label', 'biblioteca', 'idiomas', 'sermones', 'bibliotecaNota', 'idiomasNota', 'sermonesNota']) expect(p?.[k], `${lang}.${k}`).toBeTruthy();
            expect(JSON.stringify(p)).not.toMatch(/\bIA\b|\bAI\b/);
        }
    });
});

describe('tipografía serif del landing', () => {
    it('«Source Serif 4» va entre comillas y se carga: sin comillas el «4» invalida la declaración y todo sale en Inter', () => {
        const config = readFileSync(join(LANDING, 'tailwind.config.cjs'), 'utf8');
        expect(config).toMatch(/reading: \['"Source Serif 4"'/);
        expect(readFileSync(join(LANDING, 'src/styles/global.css'), 'utf8')).toMatch(/family=Source\+Serif\+4/);
    });
});

describe('imagen al compartir el enlace', () => {
    it('es la misma en el landing y en la app, de 1200×630', () => {
        const landing = join(LANDING, 'public/og-preview.png');
        const app = join(WEB, 'public/og-preview.png');
        expect(medidas(landing)).toEqual([1200, 630]);
        expect(readFileSync(landing).equals(readFileSync(app))).toBe(true);
    });

    it('las capturas viejas de 2025 ya no se publican', () => {
        const publico = readdirSync(join(WEB, 'public'));
        expect(publico.filter((n) => /_ui_\d+\.png$/.test(n))).toEqual([]);
    });
});
