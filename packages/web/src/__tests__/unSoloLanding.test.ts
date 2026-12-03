import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { destinoDeLaRaiz } from '@/lib/destinoDeLaRaiz';
import { conUtm, utmDeLaConsulta } from '../../../landing/src/lib/enlacesConUtm';

/**
 * Relanzamiento, fase 5: un solo landing. La copia en React de la app se
 * desfasó del de marketing (precios, «Free», consejería); la raíz de la app
 * ahora lleva al de marketing, y los utm viajan del landing a la app.
 */
const WEB = join(__dirname, '../..');

describe('la raíz de la app lleva al landing de marketing', () => {
    it('conserva la consulta (utm, fbclid) y el ancla, en el idioma de la app', () => {
        expect(destinoDeLaRaiz('?utm_source=meta&fbclid=x', '#precios', 'es-CL'))
            .toBe('https://preach.dosfilos.com/es/?utm_source=meta&fbclid=x#precios');
        expect(destinoDeLaRaiz('', '', 'en')).toBe('https://preach.dosfilos.com/en/');
        expect(destinoDeLaRaiz('', '', undefined)).toBe('https://preach.dosfilos.com/es/');
    });

    it('la copia en React del landing no vuelve', () => {
        for (const viejo of ['src/pages/Landing.tsx', 'src/pages/LandingV0.tsx', 'src/pages/landing/sections', 'src/pages/landing-v0']) {
            expect(existsSync(join(WEB, viejo)), viejo).toBe(false);
        }
        const app = readFileSync(join(WEB, 'src/App.tsx'), 'utf8');
        expect(app).toMatch(/path="\/" element={<RaizDeLaApp \/>}/);
        expect(app).not.toMatch(/landing-v0/);
    });

    it('el index de la app ya no lleva un FAQ ni una oferta propios (se desfasaban)', () => {
        const html = readFileSync(join(WEB, 'index.html'), 'utf8');
        expect(html).not.toContain('application/ld+json');
    });
});

describe('los utm del landing viajan a la app', () => {
    const utm = { utm_source: 'meta', utm_campaign: 'relanzamiento' };

    it('se agregan a los enlaces a la app', () => {
        expect(conUtm('https://app.preach.dosfilos.com/register', utm))
            .toBe('https://app.preach.dosfilos.com/register?utm_source=meta&utm_campaign=relanzamiento');
        expect(conUtm('https://app.preach.dosfilos.com/register?plan=pro', utm))
            .toBe('https://app.preach.dosfilos.com/register?plan=pro&utm_source=meta&utm_campaign=relanzamiento');
    });

    it('no tocan otros sitios, ni un enlace con campaña propia, ni sin utm', () => {
        expect(conUtm('https://preach.dosfilos.com/es/#precios', utm)).toBe('https://preach.dosfilos.com/es/#precios');
        const manual = 'https://app.preach.dosfilos.com/recursos/manual-para-predicadores?utm_source=landing&utm_medium=hero_link';
        expect(conUtm(manual, utm)).toBe(manual);
        expect(conUtm('https://app.preach.dosfilos.com/register', {})).toBe('https://app.preach.dosfilos.com/register');
        // Un dominio que solo EMPIEZA igual no es la app.
        expect(conUtm('https://app.preach.dosfilos.com.evil.example/x', utm)).toBe('https://app.preach.dosfilos.com.evil.example/x');
    });

    it('lee solo las cinco claves utm de la consulta', () => {
        expect(utmDeLaConsulta('?utm_source=meta&fbclid=1&utm_term=t&otra=z')).toEqual({ utm_source: 'meta', utm_term: 't' });
    });
});
