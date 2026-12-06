import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { vi } from 'vitest';

// Vitest corre desde packages/web (en jsdom, import.meta.url no es un archivo).
const PUBLICO = resolve(process.cwd(), 'public');

/**
 * Las pruebas de la ficha dibujan el bloque del léxico de verdad: `fetch` de
 * `/language-data/v1/lexicon/…` lee el JSON generado en `public/`. Sin esto,
 * jsdom no tiene a dónde pedir y el bloque cae en «error» sin que nadie lo note.
 */
export function servirLexicoLocal() {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        const ruta = PUBLICO + url;
        if (!url.startsWith('/language-data/v1/lexicon/') || !existsSync(ruta)) return new Response('', { status: 404 });
        return new Response(readFileSync(ruta, 'utf8'), { status: 200, headers: { 'content-type': 'application/json' } });
    }));
}
