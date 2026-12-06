import { describe, it, expect, vi } from 'vitest';
import { HostedLexiconProvider } from '../HostedLexiconProvider';

const agape = { id: 'ἀγάπη', lema: 'ἀγάπη', estado: 'completa', partes: [{ nivel: 0, t: ['love'] }] };
const shardGriego = { claves: { 'ἀγάπη': 'ἀγάπη' }, entradas: { 'ἀγάπη': agape } };
const hesed = { id: 'h.ed.ab', lema: 'חֶ֫סֶד', estado: 'esquema', partes: [] };
const shardHebreo = { claves: { '2617a': 'h.ed.ab' }, entradas: { 'h.ed.ab': hesed } };
const respuesta = (status: number, body: unknown, tipo = 'application/json') =>
    ({ status, ok: status >= 200 && status < 300, headers: new Headers({ 'content-type': tipo }), json: async () => body }) as Response;

describe('HostedLexiconProvider', () => {
    it('griego: pide el archivo de las dos primeras letras, una sola vez, y normaliza el lema', async () => {
        const f = vi.fn().mockResolvedValue(respuesta(200, shardGriego));
        const p = new HostedLexiconProvider('/lx', f);
        // El mismo lema en forma descompuesta (NFD) encuentra la entrada.
        const [a, b] = await Promise.all([p.greek('ἀγάπη'), p.greek('ἀγάπη'.normalize('NFD'))]);
        expect(a).toEqual(agape);
        expect(b).toEqual(agape);
        expect(f).toHaveBeenCalledTimes(1);
        expect(f).toHaveBeenCalledWith('/lx/gr/3b1-3b3.json');
    });

    it('hebreo: por Strong con su letra; un Strong sin entrada es null', async () => {
        const f = vi.fn().mockResolvedValue(respuesta(200, shardHebreo));
        const p = new HostedLexiconProvider('/lx', f);
        expect(await p.hebrew('2617a')).toEqual(hesed);
        expect(await p.hebrew('2617b')).toBeNull();
        expect(f).toHaveBeenCalledWith('/lx/he/05.json');
        expect(f).toHaveBeenCalledTimes(1);
    });

    it('un archivo que no existe (404 o el HTML del hosting) es null; un fallo de red no queda guardado', async () => {
        const f = vi.fn()
            .mockResolvedValueOnce(respuesta(404, null))
            .mockResolvedValueOnce(respuesta(200, '<!doctype html>', 'text/html'))
            .mockResolvedValueOnce(respuesta(503, null))
            .mockResolvedValueOnce(respuesta(200, shardHebreo));
        const p = new HostedLexiconProvider('/lx', f);
        expect(await p.greek('ξένος')).toBeNull();
        expect(await p.greek('ὁ')).toBeNull();
        await expect(p.hebrew('2617a')).rejects.toThrow(/503/);
        expect(await p.hebrew('2617a')).toEqual(hesed);
    });
});
