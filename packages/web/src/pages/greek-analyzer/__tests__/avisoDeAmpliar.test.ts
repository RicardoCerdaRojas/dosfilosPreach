import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GREEK_INSIGHT_PROMPT_VERSION } from '@dosfilos/domain';
import { avisoDeAmpliar } from '../avisoDeAmpliar';

/**
 * Stg 3:17 (2026-12): un análisis con claves exegéticas, pero de una versión
 * anterior, decía «Este análisis es anterior a las claves exegéticas». Falso.
 */
const clave = { text: 'ἁγνή', significance: 'pura' };

describe('avisoDeAmpliar', () => {
    it('sin aviso cuando el análisis es de la versión vigente', () => {
        expect(avisoDeAmpliar({ promptVersion: GREEK_INSIGHT_PROMPT_VERSION, keyInsights: [clave] })).toBeNull();
    });

    it('con claves y versión vieja: el aviso genérico, no el de «anterior a las claves»', () => {
        expect(avisoDeAmpliar({ promptVersion: 14, keyInsights: [clave] })).toBe('expandPitchNewer');
        // Desde la v2 hay claves aunque el modelo no haya marcado ninguna en ese versículo.
        expect(avisoDeAmpliar({ promptVersion: 5, keyInsights: [] })).toBe('expandPitchNewer');
    });

    it('anterior a las claves de verdad (v1, o sin versión y sin claves)', () => {
        expect(avisoDeAmpliar({ promptVersion: 1 })).toBe('expandPitch');
        expect(avisoDeAmpliar({})).toBe('expandPitch');
        expect(avisoDeAmpliar({ keyInsights: [clave] })).toBe('expandPitchNewer');
    });

    it('los dos textos existen en los dos idiomas, y el genérico no habla de claves', () => {
        for (const lang of ['es', 'en']) {
            const a = JSON.parse(readFileSync(join(__dirname, `../../../i18n/locales/${lang}/greekTutor.json`), 'utf8')).analyzer;
            expect(a.expandPitch, lang).toBeTruthy();
            expect(a.expandPitchNewer, lang).toBeTruthy();
            expect(a.expandPitchNewer).not.toMatch(/clave|key/i);
        }
    });
});
