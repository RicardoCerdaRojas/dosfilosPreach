import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { vi } from 'vitest';

// En jsdom, import.meta.url no es un archivo: se parte del directorio de trabajo.
// Desde packages/web (`yarn test`) es `public/`; CI corre
// `vitest --root packages/web` desde la raíz (scripts/test-all-packages.sh).
const CANDIDATOS = [resolve(process.cwd(), 'public'), resolve(process.cwd(), 'packages/web/public')];
const PUBLICO = CANDIDATOS.find((d) => existsSync(resolve(d, 'language-data/v1/lexicon/manifest.json')));

/**
 * Las pruebas de la ficha dibujan el bloque del léxico de verdad: `fetch` de
 * `/language-data/v1/lexicon/…` lee el JSON generado en `public/`. Sin esto,
 * jsdom no tiene a dónde pedir y el bloque cae en «error» sin que nadie lo note.
 */
export function servirLexicoLocal() {
    // Sin datos, que falle aquí y no como un «sin entrada» silencioso en la ficha.
    if (!PUBLICO) throw new Error(`No encuentro el léxico generado en: ${CANDIDATOS.join(' | ')}`);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        const ruta = PUBLICO + url;
        if (!url.startsWith('/language-data/v1/lexicon/') || !existsSync(ruta)) return new Response('', { status: 404 });
        return new Response(readFileSync(ruta, 'utf8'), { status: 200, headers: { 'content-type': 'application/json' } });
    }));
}
