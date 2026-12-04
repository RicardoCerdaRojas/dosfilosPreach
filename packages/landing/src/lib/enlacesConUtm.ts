/**
 * Los utm del primer contacto viajan a la app (relanzamiento, fase 5).
 *
 * El landing (preach.dosfilos.com) y la app (app.preach.dosfilos.com) son
 * orígenes distintos: el localStorage de uno no lo ve el otro. Sin esto, quien
 * llega por un anuncio y se registra queda en la app sin campaña, y el embudo
 * de la fase 4 no puede atribuir el alta. Al hacer clic en un enlace a la app,
 * se le agregan los utm guardados (o los de la URL actual), sin pisar los que el
 * enlace ya trae (p. ej. los del manual).
 */

export const ORIGEN_DE_LA_APP = 'https://app.preach.dosfilos.com';
export const CLAVES_UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;
export type Utm = Partial<Record<(typeof CLAVES_UTM)[number], string>>;

export function utmDeLaConsulta(consulta: string): Utm {
    const qs = new URLSearchParams(consulta);
    const utm: Utm = {};
    for (const k of CLAVES_UTM) {
        const v = qs.get(k);
        if (v) utm[k] = v;
    }
    return utm;
}

/** El enlace con los utm agregados; si no va a la app o no hay utm, igual que antes. */
export function conUtm(href: string, utm: Utm): string {
    const claves = CLAVES_UTM.filter((k) => utm[k]);
    if (claves.length === 0) return href;
    let url: URL;
    try {
        url = new URL(href);
    } catch {
        return href;
    }
    // El ORIGEN exacto: «app.preach.dosfilos.com.otro.sitio» no es la app.
    if (url.origin !== ORIGEN_DE_LA_APP) return href;
    // Un enlace con campaña propia (el manual) la conserva entera.
    if (CLAVES_UTM.some((k) => url.searchParams.has(k))) return href;
    for (const k of claves) url.searchParams.set(k, utm[k]!);
    return url.toString();
}

function utmGuardados(): Utm {
    try {
        const crudo = localStorage.getItem('utm_first_touch');
        const leido = crudo ? (JSON.parse(crudo) as Record<string, unknown>) : {};
        const utm: Utm = {};
        for (const k of CLAVES_UTM) if (typeof leido[k] === 'string') utm[k] = leido[k] as string;
        return utm;
    } catch {
        return {};
    }
}

/** Se instala una vez: reescribe el enlace justo antes de seguirlo (clic, botón medio, teclado). */
export function instalarEnlacesConUtm(doc: Document = document): void {
    const reescribir = (ev: Event) => {
        const a = (ev.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
        if (!a) return;
        const utm = { ...utmGuardados() };
        if (Object.keys(utm).length === 0) Object.assign(utm, utmDeLaConsulta(doc.location?.search ?? ''));
        const nuevo = conUtm(a.href, utm);
        if (nuevo !== a.href) a.href = nuevo;
    };
    doc.addEventListener('mousedown', reescribir, true);
    doc.addEventListener('click', reescribir, true);
    doc.addEventListener('keydown', (ev) => {
        if ((ev as KeyboardEvent).key === 'Enter') reescribir(ev);
    }, true);
}
