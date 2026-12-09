import { describe, it, expect } from 'vitest';
import { esGeminiSinSaldo } from '../geminiSinSaldo';
import { isTransientGeminiError } from '../geminiRetry';

/** El error tal como lo dejó el registro de `extractRangeTask` el 2026-09-16. */
const DEL_INCIDENTE = Object.assign(
    new Error(
        '{"error":{"code":429,"message":"Your prepayment credits are depleted. Please go to AI Studio at '
        + 'https://ai.studio/projects to manage your project and billing.","status":"RESOURCE_EXHAUSTED"}}',
    ),
    { status: 429 },
);

/** Un 429 de límite de velocidad: el que SÍ se arregla esperando. */
const LIMITE_DE_VELOCIDAD = Object.assign(
    new Error('{"error":{"code":429,"message":"Resource has been exhausted (e.g. check quota).","status":"RESOURCE_EXHAUSTED"}}'),
    { status: 429 },
);

describe('esGeminiSinSaldo', () => {
    it('reconoce el 429 de saldo agotado del incidente', () => {
        expect(esGeminiSinSaldo(DEL_INCIDENTE)).toBe(true);
    });

    it('lo reconoce aunque Google cambie la redacción y quite «prepayment»', () => {
        expect(esGeminiSinSaldo(new Error('429: Your credits are depleted.'))).toBe(true);
    });

    it('lo reconoce también envuelto en `cause`', () => {
        expect(esGeminiSinSaldo({ message: 'falló el rango', cause: DEL_INCIDENTE })).toBe(true);
    });

    it('no confunde un límite de velocidad con falta de saldo', () => {
        expect(esGeminiSinSaldo(LIMITE_DE_VELOCIDAD)).toBe(false);
    });

    it('no reacciona a errores sin mensaje', () => {
        expect(esGeminiSinSaldo(null)).toBe(false);
        expect(esGeminiSinSaldo({ status: 429 })).toBe(false);
        expect(esGeminiSinSaldo(new Error('fetch failed'))).toBe(false);
    });
});

describe('la política de reintentos y el saldo agotado', () => {
    it('NO reintenta un 429 de saldo agotado: no se arregla solo', () => {
        expect(isTransientGeminiError(DEL_INCIDENTE)).toBe(false);
    });

    it('sigue reintentando el 429 de límite de velocidad', () => {
        expect(isTransientGeminiError(LIMITE_DE_VELOCIDAD)).toBe(true);
    });
});
