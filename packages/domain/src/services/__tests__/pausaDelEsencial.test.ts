import { describe, expect, it } from 'vitest';
import { leerPausa } from '../pausaDelEsencial';

describe('leerPausa (fase 2)', () => {
    it('callable: details.code y la función', () => {
        expect(leerPausa({ code: 'functions/failed-precondition', details: { code: 'funcion-pausada', feature: 'sermon.generateDraft' } }))
            .toEqual({ motivo: 'pausada', feature: 'sermon.generateDraft' });
        expect(leerPausa({ code: 'functions/resource-exhausted', details: { code: 'cuota-agotada', feature: 'consultar' } }))
            .toEqual({ motivo: 'cuota', feature: 'consultar' });
    });

    it('streaming: el 403 con el código en el cuerpo, aunque venga envuelto', () => {
        const e = new Error('Error en generación de sermón: sseChat: 403 {"error":"Elige un plan","code":"funcion-pausada"}');
        expect(leerPausa(e)).toEqual({ motivo: 'pausada', feature: null });
        expect(leerPausa(new Error('sseChat: 403 {"error":"Alcanzaste tu límite","code":"cuota-agotada"}'))).toEqual({ motivo: 'cuota', feature: null });
        expect(leerPausa(new Error('sseChat: 403 {"error":"x","code":"funcion-pausada","feature":"sermonWizard.chatStream"}'))).toEqual({ motivo: 'pausada', feature: 'sermonWizard.chatStream' });
        expect(leerPausa(Object.assign(new Error('x'), { name: 'CuotaAgotada' }))).toEqual({ motivo: 'cuota', feature: null });
    });

    it('lo demás no es pausa: el límite por hora tampoco', () => {
        expect(leerPausa(new Error('sseChat: 500'))).toBeNull();
        expect(leerPausa({ code: 'functions/resource-exhausted', message: 'Demasiadas consultas seguidas.' })).toBeNull();
        expect(leerPausa(null)).toBeNull();
        expect(leerPausa('texto')).toBeNull();
    });
});
