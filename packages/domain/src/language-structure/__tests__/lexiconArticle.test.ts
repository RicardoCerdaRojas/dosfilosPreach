import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { greekLexiconShard, hebrewLexiconShard, lexiconPartText, oshbStrongKeys, type LexiconArticle, type LexiconShard } from '../lexiconArticle';
// Script de node (las funciones son puras): se prueba lo mismo que genera los datos.
import { ALIAS_GRIEGO, fragmentoGriego, fragmentoHebreo, griego, hebreo, partesDeEntrada } from '../../../../../scripts/language-structure/lexicons.mjs';

/**
 * Los léxicos de la ficha de palabra (fase 5c). Reglas puras, el paso del XML
 * a partes y tramos, y los datos GENERADOS: cobertura sobre todas las palabras
 * del NT y del AT de los capítulos que usa el analizador.
 */
const RAIZ = fileURLToPath(new URL('../../../../web/public/language-data/v1/', import.meta.url));
const leer = <T>(rel: string): T => JSON.parse(readFileSync(RAIZ + rel, 'utf8')) as T;
const archivos = (lang: 'gr' | 'he') => readdirSync(`${RAIZ}lexicon/${lang}`).map((f) => f.replace(/\.json$/, ''));
const cache = new Map<string, LexiconShard>();
const shard = (rel: string) => (cache.has(rel) ? cache.get(rel)! : (cache.set(rel, leer<LexiconShard>(`lexicon/${rel}.json`)), cache.get(rel)!));
const griegaDe = (lema: string): LexiconArticle | undefined => {
    const s = shard(`gr/${greekLexiconShard(lema)}`);
    return s.entradas[s.claves[lema.normalize('NFC')]!];
};
const hebreaDe = (strong: string): LexiconArticle | undefined => {
    const s = shard(`he/${hebrewLexiconShard(strong)}`);
    return s.entradas[s.claves[strong]!];
};
const texto = (e: LexiconArticle) => e.partes.map(lexiconPartText).join(' ');

describe('léxicos — reglas', () => {
    it('Strong de un lema de OSHB: sin prefijos, con su letra, sin «+»', () => {
        expect(oshbStrongKeys('b/7225')).toEqual(['7225']);
        expect(oshbStrongKeys('1254 a')).toEqual(['1254a']);
        expect(oshbStrongKeys('c/d/1961')).toEqual(['1961']);
        expect(oshbStrongKeys('m/1035+')).toEqual(['1035']);
        // Una palabra que es solo la partícula (לוֹ, וְלָהֶם) lleva a la entrada de la partícula; un prefijo, no.
        expect(oshbStrongKeys('l')).toEqual(['l']);
        expect(oshbStrongKeys('c/l')).toEqual(['l']);
        expect(oshbStrongKeys('x')).toEqual([]);
        expect(oshbStrongKeys(['l/853', 'b'])).toEqual(['853', 'b']);
        expect(oshbStrongKeys(undefined)).toEqual([]);
        expect(oshbStrongKeys('d/1004 b')).toEqual(['1004b']);
        // Los tokens de una palabra, sin repetir.
        expect(oshbStrongKeys(['c/853', 'd/8064', '853'])).toEqual(['853', '8064']);
    });

    it('el reparto del dominio es el mismo que el del script', () => {
        for (const l of ['ἀγάπη', 'ὁ', 'Ἰησοῦς', 'ῥῆμα', 'ἀγάπη'.normalize('NFD')]) expect(greekLexiconShard(l), l).toBe(fragmentoGriego(l.normalize('NFC')));
        for (const s of ['1', '499', '500', '1254a', '8674', 'l', 'b']) expect(hebrewLexiconShard(s), s).toBe(fragmentoHebreo(s));
        expect(greekLexiconShard('ἀγάπη')).toBe('3b1-3b3');
        expect(hebrewLexiconShard('1254a')).toBe('02');
        expect(hebrewLexiconShard('l')).toBe('particulas');
    });
});

describe('léxicos — del XML a partes', () => {
    it('Abbott-Smith: sentidos con número y nivel, glosas, griego, hebreo y citas con OSIS; sin el conteo de apariciones', () => {
        const xml = '<note type="occurrencesNT">116</note><form>† <orth>ἀγάπη</orth></form> [in LXX for <foreign xml:lang="heb">אַהֲבָה</foreign>] <sense><gloss>love</gloss>. <sense n="1.">to one another, <ref osisRef="John.13.35">Jo 13:35</ref>; </sense></sense><re><emph>SYN.</emph>: <ref><foreign xml:lang="grc">φιλία</foreign></ref></re>';
        expect(partesDeEntrada(xml, 'as')).toEqual([
            { nivel: 0, t: ['† ', ['grc', 'ἀγάπη'], ' [in LXX for ', ['he', 'אַהֲבָה'], ']'] },
            { nivel: 1, t: [['d', 'love'], '.'] },
            { n: '1.', nivel: 2, t: ['to one another, ', ['ref', 'Jo 13:35', 'John.13.35'], ';'] },
            { nivel: 0, t: [['i', 'SYN.'], ': ', ['grc', 'φιλία']] },
        ]);
    });

    it('BDB: binyan como rótulo, definiciones, sin el estado de la transcripción; espacios de más se juntan', () => {
        const xml = '<w>בָּרָא</w>  53 <pos>vb</pos>. <def>create</def>\n\t<sense><stem>Qal</stem>  <def>shape</def></sense>\n<status p="135">base</status>';
        expect(partesDeEntrada(xml, 'bdb')).toEqual([
            { nivel: 0, t: [['he', 'בָּרָא'], ' 53 vb. ', ['d', 'create']] },
            { nivel: 1, t: [['b', 'Qal'], ' ', ['d', 'shape']] },
        ]);
    });

    it('BDB: el Strong con su letra lleva a su homógrafo; una remisión «v. X» se sigue; lo vacío («new») no entra', () => {
        const bdb = [
            '<entry id="b.cw.aa"><w>בָּרָא</w> <def>create</def><status p="1">base</status></entry>',
            '<entry id="b.cx.aa"><w>בָּרָא</w> <def>be fat</def><status p="1">ref</status></entry>',
            '<entry id="x.re.mi"><w>דְּדָ֫נֶה</w> v. <w src="b.cx.aa">דְּדָן</w><status p="1">made</status></entry>',
            '<entry id="n.ue.vo"><w>ענז</w><status p="1">new</status></entry>',
        ].join('');
        const indice = '<entry id="a1"><xref bdb="b.cw.aa" strong="1254"/></entry><entry id="a2"><xref bdb="b.cx.aa"/></entry><entry id="a3"><xref bdb="x.re.mi"/></entry><entry id="a4"><xref bdb="n.ue.vo"/></entry>';
        const aug = '<w aug="1254a">a1</w><w aug="1254b">a2</w><w aug="9000">a3</w><w aug="9001">a4</w>';
        const { claves, entradas } = hebreo(bdb, indice, aug);
        expect(claves).toEqual({ '1254a': 'b.cw.aa', '1254b': 'b.cx.aa', '9000': 'b.cx.aa' });
        expect(entradas['b.cw.aa']).toMatchObject({ lema: 'בָּרָא', estado: 'esquema' });
        expect(entradas['b.cx.aa']).toMatchObject({ estado: 'completa' });
    });

    it('lo que no es texto del léxico no se muestra: comentarios, notas del transcriptor; arameo como hebreo; entidades hexadecimales; puntuación suelta se pega', () => {
        const xml = '<sense n="1.">wind<!-- typed="DSAW" checked="BVDH" -->, Mt 7:25 <note type="transcriber">Transcriber note: x</note><note>possible misspelling</note><foreign xml:lang="arc">אַבָּא</foreign> &#x221A;</sense><sense>.</sense>';
        expect(partesDeEntrada(xml, 'as')).toEqual([{ n: '1.', nivel: 1, t: ['wind, Mt 7:25 ', ['he', 'אַבָּא'], ' √', '.'] }]);
        const bdb = '<w>בְּ</w> (Ar. <foreign xml:lang="ara">Arabic</foreign>, <foreign xml:lang="grc">ἐν</foreign>)<!--?-->';
        expect(partesDeEntrada(bdb, 'bdb')).toEqual([{ nivel: 0, t: [['he', 'בְּ'], ' (Ar. ', ['i', '[Arabic]'], ', ', ['grc', 'ἐν'], ')'] }]);
    });

    it('BDB: «v. X» sin definición ni citas es remisión aunque diga «done»; «id. [a.be.ad]» pone la palabra de esa entrada', () => {
        const bdb = [
            '<entry id="a.aa.aa"><w>שָׁבַע</w> <def>swear</def><status p="1">base</status></entry>',
            '<entry id="a.aa.ab"><w>אַשְׁבֵּעַ</w> v. <w src="a.aa.aa">שׁבע</w>.<status p="1">done</status></entry>',
            '<entry id="a.aa.ac"><w>אַדּוֹן</w> id. [<w src="a.aa.ad">a.aa.ad</w>] <ref r="Neh.7.61">Ne 7:61</ref>.<status p="1">done</status></entry>',
            '<entry id="a.aa.ad"><w>אַדָּן</w> <def>lord</def><status p="1">done</status></entry>',
            '<entry id="a.aa.ae"><w>אֶלְדָּד</w> v. <w src="x.no.ex">אֶלְדָּד</w> supr.<status p="1">ref</status></entry>',
        ].join('');
        const indice = ['ab', 'ac', 'ae'].map((x) => `<entry id="i${x}"><xref bdb="a.aa.${x}"/></entry>`).join('');
        const aug = '<w aug="791">iab</w><w aug="114">iac</w><w aug="449">iae</w>';
        const { claves, entradas } = hebreo(bdb, indice, aug);
        expect(claves).toEqual({ '791': 'a.aa.aa', '114': 'a.aa.ac', '449': 'a.aa.ae' });
        expect(entradas['a.aa.ac']!.partes[0]!.t).toContainEqual(['he', 'אַדָּן']);
        expect(JSON.stringify(entradas['a.aa.ac'])).not.toMatch(/a\.aa\.ad/);
        // Remisión a una entrada que no existe: queda la propia.
        expect(entradas['a.aa.ae']).toMatchObject({ estado: 'completa', lema: 'אֶלְדָּד' });
    });

    it('Abbott-Smith: la clave del TEI trae sus Strong («ἅγιος|G40»); un alias a una entrada que no existe falla', () => {
        const xml = '<entry lemma="ἅγιος|G40" strong="G39"><sense><gloss>holy</gloss></sense></entry>';
        const r = () => griego(xml, '');
        expect(() => r()).toThrow(/Alias .* no tiene esa entrada/);
        const todos = Object.values(ALIAS_GRIEGO as Record<string, string>).map((a) => `<entry lemma="${a}"><sense>x</sense></entry>`).join('');
        const { claves } = griego(xml + todos, '"ἁγιος": "ἅγιος",');
        expect(claves['ἅγιος']).toBe('ἅγιος');
        expect(claves['ἁγιος']).toBe('ἅγιος');
        expect(claves['σῴζω']).toBe('σώζω');
    });
});

describe('léxicos — datos generados', () => {
    it('cada clave está en el archivo que le toca', () => {
        for (const [lang, fn] of [['gr', greekLexiconShard], ['he', hebrewLexiconShard]] as const) {
            for (const f of archivos(lang)) {
                const s = shard(`${lang}/${f}`);
                for (const [clave, id] of Object.entries(s.claves)) {
                    expect(fn(clave), `${lang} ${clave}`).toBe(f);
                    expect(s.entradas[id], `${lang} ${clave}`).toBeDefined();
                }
            }
        }
    });

    it('solo tipos de tramo conocidos, citas con OSIS, ninguna parte vacía', () => {
        const tipos = new Set(['d', 'grc', 'he', 'i', 'b', 'ref']);
        let citas = 0;
        let bienFormadas = 0;
        for (const lang of ['gr', 'he'] as const) {
            for (const f of archivos(lang)) {
                for (const e of Object.values(shard(`${lang}/${f}`).entradas)) {
                    expect(['completa', 'esquema'], e.id).toContain(e.estado);
                    const todo = JSON.stringify(e.partes);
                    // Nada del marcado a la vista: comentarios, notas del transcriptor, ids del BDB, entidades.
                    expect(todo, e.id).not.toMatch(/!--|Transcriber|&#x|"he","[a-z]\.[a-z]{2}\.[a-z]{2}"/);
                    for (const p of e.partes) {
                        expect(p.t.length, e.id).toBeGreaterThan(0);
                        for (const r of p.t) {
                            if (typeof r === 'string') continue;
                            expect(tipos.has(r[0]), `${e.id} ${r[0]}`).toBe(true);
                            if (r[0] === 'ref') {
                                expect(r[2], e.id).toBeTruthy();
                                citas += 1;
                                // La fuente trae algunas mal formadas («Ezra,6,15»); la ficha muestra el texto, no la clave.
                                if (/^(LXX:)?\d?[A-Za-z]+\.\d+(\.\d+)?(-|$)/.test(r[2])) bienFormadas += 1;
                            }
                        }
                    }
                }
            }
        }
        expect(citas).toBeGreaterThan(45_000);
        expect(bienFormadas / citas).toBeGreaterThan(0.995);
    });

    it('cubre todas las palabras del NT salvo seis lemas que Abbott-Smith no trae, y todas las del AT salvo 11 Strong sin letra', () => {
        const faltaGr = new Set<string>();
        for (const libro of readdirSync(`${RAIZ}gr`)) {
            for (const cap of readdirSync(`${RAIZ}gr/${libro}`)) {
                for (const w of leer<{ words: { l: string }[] }>(`gr/${libro}/${cap}`).words) if (!griegaDe(w.l)) faltaGr.add(w.l.normalize('NFC'));
            }
        }
        expect([...faltaGr].sort()).toEqual(['καθοπλίζω', 'καθοράω', 'κατάβασις', 'μόδιος', 'συγκαθίζω', 'ῥάπισμα'].sort());
        let total = 0;
        let falta = 0;
        for (const libro of readdirSync(`${RAIZ}he`)) {
            for (const cap of readdirSync(`${RAIZ}he/${libro}`)) {
                for (const w of leer<{ words: { l?: string }[] }>(`he/${libro}/${cap}`).words) {
                    for (const k of oshbStrongKeys(w.l)) {
                        total += 1;
                        if (!hebreaDe(k)) falta += 1;
                    }
                }
            }
        }
        expect(total).toBeGreaterThan(300_000);
        expect(falta).toBeLessThanOrEqual(25);
    });

    it('los casos que vimos al medir: ἀγάπη con su cita y su equivalente de la LXX; חֶסֶד y בָּרָא separados de sus homógrafos', () => {
        const agape = griegaDe('ἀγάπη')!;
        expect(agape.partes.flatMap((p) => p.t)).toContainEqual(['ref', 'Jo 13:35', 'John.13.35']);
        expect(texto(agape)).toMatch(/in LXX for אַהֲבָה/);
        expect(texto(griegaDe('ἀποκρίνομαι')!)).toMatch(/^ἀπο-κρίνω,/);
        expect(texto(hebreaDe('2617a')!)).toMatch(/goodness/);
        expect(texto(hebreaDe('2617b')!)).toMatch(/shame/);
        expect(texto(hebreaDe('1254a')!)).toMatch(/create/);
        expect(texto(hebreaDe('1254b')!)).toMatch(/fat/);
        expect(hebreaDe('2617a')!.estado).toBe('esquema');
        // Remisiones «v. X» que la fuente marca como entradas: llevan a la entrada.
        expect(texto(hebreaDe('791')!)).toMatch(/swear/);
        // Las palabras que son solo una partícula (לוֹ) tienen la entrada de la partícula.
        expect(texto(hebreaDe('l')!)).toMatch(/^לְ prep\./);
        expect(texto(griegaDe('ἄνεμος')!)).toMatch(/Mt 7:25/);
    });
});
