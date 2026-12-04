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
        // En atributos (`src="…" … ancho={…} alto={…}`) o en las entradas de un índice (`src: '…', … ancho: …, alto: …`).
        const usos = fuentes.flatMap(([f, c]) => [
            ...[...c.matchAll(/src="\/capturas\/([\w-]+\.png)"[\s\S]*?ancho=\{(\d+)\}\s*alto=\{(\d+)\}/g)],
            ...[...c.matchAll(/src: '\/capturas\/([\w-]+\.png)'[^}]*?ancho: (\d+), alto: (\d+)/g)],
        ].map((m) => ({ f, archivo: m[1]!, ancho: Number(m[2]), alto: Number(m[3]) })));
        expect(usos.length).toBeGreaterThanOrEqual(10);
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

describe('índice de capturas: hero y pilar de lenguas (fundador, 2026-12-04)', () => {
    const indice = readFileSync(join(LANDING, 'src/components/IndiceDeCapturas.astro'), 'utf8');
    const hero = readFileSync(join(LANDING, 'src/components/HeroCapturas.astro'), 'utf8');
    const lenguas = readFileSync(join(LANDING, 'src/components/PillarLenguas.astro'), 'utf8');
    const claves = (c: string) => [...c.matchAll(/clave: '(\w+)'/g)].map((m) => m[1]);

    it('pestañas de WAI-ARIA: la primera elegida, las demás fuera del foco', () => {
        expect(indice).toMatch(/role="tablist"/);
        expect(indice).toMatch(/role="tabpanel"/);
        expect(indice).toMatch(/aria-selected=\{i === 0 \? 'true' : 'false'\}/);
        expect(indice).toMatch(/inert=\{i === 0 \? undefined : true\}/);
        expect(indice).toMatch(/prioridad=\{prioridad && i === 0\}/);
    });

    it('nunca cambia sola: no es un carrusel', () => {
        expect(indice).not.toMatch(/setInterval|setTimeout|autoplay/i);
    });

    it('el hero: una captura por promesa del subtítulo, abre en «Biblioteca»', () => {
        expect(readFileSync(join(LANDING, 'src/components/Hero.astro'), 'utf8')).toMatch(/<HeroCapturas lang=\{lang\} \/>/);
        expect(claves(hero)).toEqual(['biblioteca', 'idiomas', 'sermones']);
        expect(hero).toMatch(/\bprioridad\b/);
    });

    it('el pilar de lenguas: la palabra, la cláusula y el argumento, a todo el ancho', () => {
        expect(claves(lenguas)).toEqual(['palabra', 'clausula', 'argumento']);
        expect(lenguas).toMatch(/marco="natural"/);
        expect(lenguas).not.toMatch(/\bprioridad\b/);
    });

    it('los textos de las pestañas y del pilar existen en los dos idiomas, sin «IA»', () => {
        for (const lang of ['es', 'en']) {
            const d = JSON.parse(readFileSync(join(WEB, `src/i18n/locales/${lang}/landing.json`), 'utf8'));
            const p = d.hero.pestanas;
            for (const k of ['label', 'biblioteca', 'idiomas', 'sermones', 'bibliotecaNota', 'idiomasNota', 'sermonesNota']) expect(p?.[k], `${lang}.hero.${k}`).toBeTruthy();
            const l = d.pillars.lenguas;
            for (const k of ['eyebrow', 'title', 'sello', 'description']) expect(l?.[k], `${lang}.lenguas.${k}`).toBeTruthy();
            expect(l.bullets.length).toBeGreaterThanOrEqual(4);
            for (const k of ['palabra', 'clausula', 'argumento']) {
                for (const c of ['titulo', 'nota', 'alt', 'leyenda']) expect(l.lamina?.[k]?.[c], `${lang}.lamina.${k}.${c}`).toBeTruthy();
            }
            expect(JSON.stringify({ p, l })).not.toMatch(/\bIA\b|\bAI\b/);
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
