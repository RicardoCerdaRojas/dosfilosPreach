import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import {
    enlaceDeBajaUnClic, enlaceDePreferencias, firmarCorreo, idDePreferencias, verificarFirma,
    PAGINA_DE_PREFERENCIAS, URL_DE_BAJA,
} from '../firmaDeCorreo';

const CLAVE = 'k'.repeat(48);

describe('firma de los enlaces de preferencias (fase 3)', () => {
    beforeEach(() => { process.env.CORREO_FIRMA = CLAVE; });
    afterEach(() => { delete process.env.CORREO_FIRMA; });

    it('el token autoriza el id de esa dirección (normalizada)', () => {
        expect(verificarFirma(firmarCorreo('  Pastor@Iglesia.org '))).toBe(idDePreferencias('pastor@iglesia.org'));
    });

    it('REVISIÓN: el token NO lleva la dirección (la URL la ven la analítica y el historial)', () => {
        const t = firmarCorreo('pastor@iglesia.org')!;
        const plano = t.split('.').map((p) => Buffer.from(p, 'base64url').toString('latin1')).join(' ');
        expect(t).not.toContain('pastor');
        expect(plano).not.toContain('pastor');
        expect(plano).not.toContain('iglesia');
    });

    it('REVISIÓN: el id NO es el sha256 del correo (el que usan Meta y Google para cruzar audiencias)', () => {
        const sha = createHash('sha256').update('pastor@iglesia.org').digest();
        const id = idDePreferencias('pastor@iglesia.org')!;
        expect(Buffer.from(id, 'base64url').equals(sha)).toBe(false);
        expect(id).not.toBe(sha.toString('hex'));
    });

    it('una firma no sirve para otro id', () => {
        const [, firma] = firmarCorreo('pastor@iglesia.org')!.split('.');
        expect(verificarFirma(`${idDePreferencias('otro@iglesia.org')}.${firma}`)).toBeNull();
    });

    it('rechaza firmas alteradas, partes de más, basura y otro secreto', () => {
        const t = firmarCorreo('pastor@iglesia.org')!;
        expect(verificarFirma(`${t.slice(0, -1)}${t.endsWith('A') ? 'B' : 'A'}`)).toBeNull();
        expect(verificarFirma(`${t}.x`)).toBeNull();
        expect(verificarFirma('nada')).toBeNull();
        expect(verificarFirma(undefined)).toBeNull();
        expect(verificarFirma(['a'])).toBeNull();
        process.env.CORREO_FIRMA = 'z'.repeat(48);
        expect(verificarFirma(t)).toBeNull();
    });

    it('los enlaces llevan el token', () => {
        expect(enlaceDePreferencias('pastor@iglesia.org')).toMatch(new RegExp(`^${PAGINA_DE_PREFERENCIAS}\\?t=`));
        expect(enlaceDeBajaUnClic('pastor@iglesia.org')).toMatch(new RegExp(`^${URL_DE_BAJA}\\?t=`));
    });

    it('sin el secreto (o uno corto) no hay id ni firma: página sin token y sin baja de un clic', () => {
        delete process.env.CORREO_FIRMA;
        expect(firmarCorreo('pastor@iglesia.org')).toBeNull();
        expect(idDePreferencias('pastor@iglesia.org')).toBeNull();
        expect(enlaceDePreferencias('pastor@iglesia.org')).toBe(PAGINA_DE_PREFERENCIAS);
        expect(enlaceDeBajaUnClic('pastor@iglesia.org')).toBeNull();
        process.env.CORREO_FIRMA = 'corta';
        expect(firmarCorreo('pastor@iglesia.org')).toBeNull();
    });

    it('mayúsculas y espacios dan el mismo id', () => {
        expect(idDePreferencias('Pastor@Iglesia.org ')).toBe(idDePreferencias('pastor@iglesia.org'));
    });
});
