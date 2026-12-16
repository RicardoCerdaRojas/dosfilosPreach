import { describe, expect, it } from 'vitest';

import {
    RVR1960_ATTRIBUTION,
    RVR1960_COPYRIGHT,
    RVR1960_NOTICE,
    SBLGNT_SOURCE_ID,
    sermonAttributions,
    referenciaEnIngles,
} from '../aggregateRequiredAttributions';

describe('atribuciones de un sermón', () => {
    it('un sermón con pasaje lleva primero el aviso de la RVR1960, con el texto de las Sociedades Bíblicas', () => {
        const blocks = sermonAttributions({ bibleReferences: ['Jonás 1:1-3'] });
        expect(blocks).toEqual([RVR1960_ATTRIBUTION]);
        expect(RVR1960_NOTICE).toBe(
            'Texto bíblico: Reina-Valera 1960™ © Sociedades Bíblicas en América Latina, 1960. Derechos renovados 1988, Sociedades Bíblicas Unidas. Utilizado con permiso.',
        );
    });

    it('sin pasaje no hay aviso; las fuentes del manifiesto siguen después del de la RVR1960', () => {
        expect(sermonAttributions({ bibleReferences: [] })).toEqual([]);
        expect(sermonAttributions({ bibleReferences: ['  '] })).toEqual([]);
        expect(sermonAttributions({})).toEqual([]);
        const manifest = { entries: [{ resourceId: SBLGNT_SOURCE_ID }] } as never;
        const blocks = sermonAttributions({ bibleReferences: ['Juan 3:16'], citationManifest: manifest });
        expect(blocks.map((b) => b.sourceId)).toEqual(['rvr1960', SBLGNT_SOURCE_ID]);
    });

    it('el aviso del lector completo no dice «con permiso»: ese permiso escrito todavía no está', () => {
        expect(RVR1960_COPYRIGHT).not.toMatch(/permiso/i);
        expect(RVR1960_NOTICE.startsWith(RVR1960_COPYRIGHT)).toBe(true);
    });

    it('un sermón citado en inglés se lee en la ASV: no lleva el aviso de la RVR1960', () => {
        expect(sermonAttributions({ bibleReferences: ['John 3:16', '1 Peter 1:3-5', 'Romans 8'] })).toEqual([]);
        expect(sermonAttributions({ bibleReferences: ['John 3:16', 'Juan 1:1'] })).toEqual([RVR1960_ATTRIBUTION]);
    });

    it('reconoce el libro en inglés y deja en español los nombres compartidos y las abreviaturas', () => {
        expect(referenciaEnIngles('John 3:16')).toBe(true);
        expect(referenciaEnIngles('1 John 2:1')).toBe(true);
        expect(referenciaEnIngles('Song of Solomon 2:1')).toBe(true);
        expect(referenciaEnIngles('Juan 3:16')).toBe(false);
        expect(referenciaEnIngles('1 Juan 2:1')).toBe(false);
        expect(referenciaEnIngles('Daniel 3')).toBe(false);
        expect(referenciaEnIngles('Jn 3:16')).toBe(false);
        expect(referenciaEnIngles('Jonás 1:1-3')).toBe(false);
    });
});
