import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { render } from '@react-email/render';
import { appCheckCallableOptions } from '../config/appCheckOptions';
import { CLAVES_DEL_CICLO, type ClaveDelCiclo } from './ciclo/calendario';
import { CorreoDelCiclo, asuntoDelCiclo, esCorreoDelFundador, type Locale } from './templates/ciclo/CorreoDelCiclo';
import { leerPrecios, preciosEn, fechaLarga, REMITENTE_DEL_FUNDADOR } from './ciclo/datosDelCiclo';
import { REMITENTE } from './remitente';
import { AnuncioDelRelanzamiento, asuntoDelAnuncio } from './templates/relanzamiento/AnuncioDelRelanzamiento';

const SUPER_ADMIN_EMAIL = 'rdocerda@gmail.com';

/**
 * Vista previa de un correo del ciclo de la prueba (fase 3) para el panel
 * `/admin/email-previews`. Mismos textos y precios que el envío real; la fecha
 * de fin es de muestra (hoy + 7 días). Solo el super admin.
 */
export const previewCorreoDelCiclo = onCall<{ clave?: string; locale?: string; name?: string }>(
    { ...appCheckCallableOptions(), region: 'us-central1' },
    async (request) => {
        if (!request.auth) throw new HttpsError('unauthenticated', 'Sign-in required');
        if (request.auth.token.email !== SUPER_ADMIN_EMAIL) throw new HttpsError('permission-denied', 'Super-admin only');

        const { clave, locale, name } = request.data ?? {};
        const l: Locale = locale === 'en' ? 'en' : 'es';
        const nombre = (typeof name === 'string' && name.trim()) || (l === 'en' ? 'Preacher' : 'Predicador');

        // El anuncio del regalo del relanzamiento (fase 5): fin a 30 días.
        if (clave === 'anuncio') {
            const finDelRegalo = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
            const html = await render(AnuncioDelRelanzamiento({
                datos: { nombre, locale: l, fechaFin: fechaLarga(finDelRegalo, 'America/Santiago', l) },
            }));
            return { clave, locale: l, subject: asuntoDelAnuncio(l), from: REMITENTE_DEL_FUNDADOR, html };
        }

        if (!CLAVES_DEL_CICLO.includes(clave as ClaveDelCiclo)) throw new HttpsError('invalid-argument', 'clave');
        const c = clave as ClaveDelCiclo;
        const fin = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

        const html = await render(CorreoDelCiclo({
            clave: c,
            datos: { nombre, locale: l, fechaFin: fechaLarga(fin, 'America/Santiago', l), precios: preciosEn(await leerPrecios(), l) },
        }));
        return {
            clave: c,
            locale: l,
            subject: asuntoDelCiclo(c, l),
            from: esCorreoDelFundador(c) ? REMITENTE_DEL_FUNDADOR : REMITENTE,
            html,
        };
    },
);
