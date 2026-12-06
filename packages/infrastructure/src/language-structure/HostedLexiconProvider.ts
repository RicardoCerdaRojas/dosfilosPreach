import {
    greekLexiconShard,
    hebrewLexiconShard,
    type ILexiconArticleProvider,
    type LexiconArticle,
    type LexiconShard,
} from '@dosfilos/domain';

/**
 * Lee los léxicos de la ficha de palabra que sirve el propio sitio
 * (`/language-data/v1/lexicon/{gr,he}/<archivo>.json`, generados por
 * `scripts/language-structure/lexicons.mjs`). Baja solo el archivo de la
 * palabra abierta (pocas decenas de KB) y lo guarda: la siguiente palabra del
 * mismo archivo no vuelve a pedirlo.
 */
export class HostedLexiconProvider implements ILexiconArticleProvider {
    private readonly cache = new Map<string, Promise<LexiconShard | null>>();

    constructor(
        private readonly baseUrl = '/language-data/v1/lexicon',
        private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
    ) { }

    async greek(lemma: string): Promise<LexiconArticle | null> {
        const clave = lemma.normalize('NFC');
        return this.buscar(`gr/${greekLexiconShard(clave)}`, clave);
    }

    async hebrew(strong: string): Promise<LexiconArticle | null> {
        return this.buscar(`he/${hebrewLexiconShard(strong)}`, strong);
    }

    private async buscar(archivo: string, clave: string): Promise<LexiconArticle | null> {
        const shard = await this.archivo(archivo);
        const id = shard?.claves[clave];
        return id ? shard!.entradas[id] ?? null : null;
    }

    private archivo(key: string): Promise<LexiconShard | null> {
        const enCurso = this.cache.get(key);
        if (enCurso) return enCurso;
        const pedido = this.descargar(key).catch(err => {
            // Un fallo de red no se queda guardado: el próximo pedido reintenta.
            this.cache.delete(key);
            throw err;
        });
        this.cache.set(key, pedido);
        return pedido;
    }

    private async descargar(key: string): Promise<LexiconShard | null> {
        const res = await this.fetchImpl(`${this.baseUrl}/${key}.json`);
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`lexicon ${key}: HTTP ${res.status}`);
        // El hosting reescribe toda ruta inexistente a index.html con 200.
        if (!(res.headers.get('content-type') ?? '').includes('json')) return null;
        return (await res.json()) as LexiconShard;
    }
}
