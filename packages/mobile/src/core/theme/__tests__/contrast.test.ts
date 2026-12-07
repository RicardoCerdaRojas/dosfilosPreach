import { describe, expect, it } from '@jest/globals';

import { APP_DARK, APP_EINK, APP_LIGHT } from '../appTheme';
import { READING_MODES } from '../readingModes';

/**
 * AA en los colores de texto (lote «Legible y accesible»): 4,5 a 1 para el
 * texto normal. Los apagados se usan en textos de 12 pt; antes pasaban por
 * 2,6 a 1 en el tema claro y nadie lo notaba hasta leerlo al sol.
 */
const AA = 4.5;

function luminance(hex: string): number {
    const h = hex.replace('#', '');
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!);
}

function contrast(a: string, b: string): number {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
}

describe('contraste AA de los temas de la app', () => {
    for (const [name, theme] of Object.entries({ claro: APP_LIGHT, oscuro: APP_DARK, tinta: APP_EINK })) {
        it(`${name}: primario, secundario y apagado sobre fondo, superficie y hundido`, () => {
            for (const fg of [theme.textPrimary, theme.textSecondary, theme.textMuted]) {
                for (const bg of [theme.background, theme.surface, theme.surfaceSunken]) {
                    expect({ fg, bg, ratio: contrast(fg, bg) >= AA }).toEqual({ fg, bg, ratio: true });
                }
            }
        });
    }

    it('el secundario sigue más oscuro que el apagado en el tema claro (la jerarquía se ve)', () => {
        expect(contrast(APP_LIGHT.textSecondary, APP_LIGHT.background)).toBeGreaterThan(contrast(APP_LIGHT.textMuted, APP_LIGHT.background));
    });
});

describe('contraste AA de los modos de lectura del atril', () => {
    for (const [mode, tokens] of Object.entries(READING_MODES)) {
        it(`${mode}: texto y avisos del reloj sobre fondo y superficie`, () => {
            for (const fg of [tokens.textPrimary, tokens.textSecondary, tokens.timerOk, tokens.timerWarn, tokens.timerOver]) {
                for (const bg of [tokens.background, tokens.surface]) {
                    expect({ mode, fg, bg, ok: contrast(fg, bg) >= AA }).toEqual({ mode, fg, bg, ok: true });
                }
            }
        });
    }
});
