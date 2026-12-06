import { useEffect, useState } from 'react';
import type { LexiconArticle } from '@dosfilos/domain';
import { HostedLexiconProvider } from '@dosfilos/infrastructure';

/** Uno para toda la app (su caché por archivo sirve a todas las fichas), creado al primer uso. */
let proveedor: HostedLexiconProvider | null = null;
const elProveedor = () => (proveedor ??= new HostedLexiconProvider());

export type EstadoLexico =
    | { readonly estado: 'cargando' }
    | { readonly estado: 'error' }
    | { readonly estado: 'listo'; readonly entradas: readonly LexiconArticle[] };

/**
 * Las entradas de léxico de una palabra: la de Abbott-Smith del lema griego,
 * o las del BDB de cada Strong del lema de OSHB (una palabra hebrea puede
 * traer dos). Sin claves no pide nada.
 */
export function useLexiconArticles(idioma: 'gr' | 'he', claves: readonly string[]): EstadoLexico {
    const llave = `${idioma}:${claves.join('|')}`;
    // El resultado recuerda de qué palabra es: la ficha reusa el bloque al pasar a la palabra siguiente,
    // y sin esto se vería un instante la entrada anterior.
    const [hecho, setHecho] = useState<{ llave: string; estado: EstadoLexico } | null>(null);
    useEffect(() => {
        let vivo = true;
        const resto = llave.slice(idioma.length + 1);
        const lista = resto ? resto.split('|') : [];
        Promise.all(lista.map((c) => (idioma === 'gr' ? elProveedor().greek(c) : elProveedor().hebrew(c))))
            .then((rs) => {
                if (!vivo) return;
                // Dos Strong que remiten a la misma entrada se muestran una vez.
                const vistas = new Set<string>();
                const entradas = rs.filter((e): e is LexiconArticle => !!e && !vistas.has(e.id) && !!vistas.add(e.id));
                setHecho({ llave, estado: { estado: 'listo', entradas } });
            })
            .catch((err) => {
                console.error('[useLexiconArticles]', err);
                if (vivo) setHecho({ llave, estado: { estado: 'error' } });
            });
        return () => {
            vivo = false;
        };
    }, [idioma, llave]);
    return hecho?.llave === llave ? hecho.estado : { estado: 'cargando' };
}
