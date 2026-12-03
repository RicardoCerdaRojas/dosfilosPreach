/** El landing de marketing (Astro). La raíz de la app lleva aquí (fase 5). */
export const SITIO_DE_MARKETING = 'https://preach.dosfilos.com';

/** La misma consulta (utm, fbclid) y el mismo ancla, en el idioma de la app. */
export function destinoDeLaRaiz(consulta: string, ancla: string, idioma: string | undefined): string {
    const lang = (idioma ?? '').toLowerCase().startsWith('en') ? 'en' : 'es';
    return `${SITIO_DE_MARKETING}/${lang}/${consulta}${ancla}`;
}
