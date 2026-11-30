import { describe, it, expect } from 'vitest';
import { sermonContentFingerprint, wizardWouldOverwriteEdits } from '../sermonWizardRendering';

const wp = (renderedFingerprint?: string) => ({ currentStep: 3, passage: 'Jonás 1', lastSaved: new Date(), ...(renderedFingerprint ? { renderedFingerprint } : {}) }) as never;

describe('wizardWouldOverwriteEdits (fase 2, D2)', () => {
    it('la huella ignora espacios de más y distingue textos distintos', () => {
        expect(sermonContentFingerprint('Uno  dos\n')).toBe(sermonContentFingerprint('Uno dos'));
        expect(sermonContentFingerprint('Uno dos')).not.toBe(sermonContentFingerprint('Uno tres'));
    });

    it('texto vacío o igual al del asistente: no hay nada que pisar', () => {
        expect(wizardWouldOverwriteEdits({ content: '', wizardProgress: wp() }, 'Nuevo')).toBe(false);
        expect(wizardWouldOverwriteEdits({ content: 'Igual', wizardProgress: wp() }, 'Igual')).toBe(false);
    });

    it('el texto es el que escribió el asistente la última vez: se reemplaza sin preguntar', () => {
        const previo = 'Versión 1 del asistente.';
        expect(wizardWouldOverwriteEdits({ content: previo, wizardProgress: wp(sermonContentFingerprint(previo)) }, 'Versión 2.')).toBe(false);
    });

    it('REGRESIÓN: el pastor lo corrigió en el editor después: se pregunta', () => {
        const previo = 'Versión 1 del asistente.';
        expect(wizardWouldOverwriteEdits({ content: 'Versión 1 corregida en el púlpito.', wizardProgress: wp(sermonContentFingerprint(previo)) }, 'Versión 2.')).toBe(true);
    });

    it('sin huella (sermones de antes o unificados) y distinto: se pregunta', () => {
        expect(wizardWouldOverwriteEdits({ content: 'Texto de la copia publicada.', wizardProgress: wp() }, 'Otro texto.')).toBe(true);
        expect(wizardWouldOverwriteEdits({ content: 'Texto.', wizardProgress: undefined }, 'Otro.')).toBe(true);
    });
});
