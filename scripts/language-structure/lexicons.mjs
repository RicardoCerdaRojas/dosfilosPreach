#!/usr/bin/env node
/**
 * Los léxicos de la ficha de palabra (fase 5c de docs/FASE_CONFESIONES_PD_2026-12.md,
 * decisiones D12–D15): Abbott-Smith para el griego del NT y el BDB para el
 * hebreo, como JSON estático en `packages/web/public/language-data/v1/lexicon/`.
 *
 *   - Abbott-Smith, *A Manual Greek Lexicon of the New Testament* (1922),
 *     dominio público; marcado TEI de translatable-exegetical-tools. Clave:
 *     el lema de MorphGNT (lo que trae cada palabra del analizador griego).
 *   - Brown-Driver-Briggs (1906), dominio público; edición digital de Open
 *     Scriptures (CC BY 4.0). Clave: el Strong de OSHB con su letra
 *     («1254a»), que el `AugIndex` del mismo proyecto lleva a la entrada
 *     exacta (1254a «crear» ≠ 1254b «engordar»). Las remisiones («v. X») se
 *     siguen; cada entrada dice si es completa (con citas) o solo el esquema
 *     de sentidos del BDB (`base`, sin citas).
 *
 * Sin HTML: cada entrada es una lista de partes (un sentido, con su número y
 * su nivel) y cada parte, una lista de tramos (texto, definición, griego,
 * hebreo, cita). La ficha los dibuja con React, sin `innerHTML`.
 *
 * Repartido para bajar solo lo que se abre: el griego por las dos primeras
 * letras del lema, el hebreo por tramos de 500 números de Strong (y las
 * partículas de una letra, «l», «b»…, en su propio archivo). Las funciones de
 * reparto tienen su gemela en el dominio (`language-structure/lexiconArticle.ts`)
 * y una prueba exige que coincidan.
 *
 * Fuentes FIJADAS por commit; las descargas quedan en `.cache/language-structure/`.
 *
 *   node scripts/language-structure/lexicons.mjs
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const SOURCES = {
    abbottSmith: {
        repo: 'translatable-exegetical-tools/Abbott-Smith',
        sha: '8c00cb244761aa23659421a8cbbbf7a3b27b7d59',
        archivos: ['abbott-smith.tei_lemma.xml', 'gnt2asLookups.js'],
        license: 'Dominio público (texto de 1922 y su marcado TEI)',
    },
    bdb: {
        repo: 'openscriptures/HebrewLexicon',
        sha: '21c9add13bc727d3a951361778e97e3ff7afd1ce',
        archivos: ['BrownDriverBriggs.xml', 'LexicalIndex.xml', 'AugIndex.xml'],
        license: 'Texto de 1906 de dominio público; edición digital: Open Scriptures, CC BY 4.0',
    },
};

export const ATRIBUCION = {
    gr: 'G. Abbott-Smith, A Manual Greek Lexicon of the New Testament (1922), dominio público; marcado TEI: translatable-exegetical-tools.',
    he: 'Brown, Driver y Briggs, A Hebrew and English Lexicon of the Old Testament (1906), dominio público; edición digital: Open Scriptures Hebrew Bible Project (CC BY 4.0).',
};

const OUT = 'packages/web/public/language-data/v1/lexicon';
const CACHE = '.cache/language-structure';

async function descargar(src, path) {
    const { repo, sha } = SOURCES[src];
    const local = join(CACHE, sha.slice(0, 12), path);
    if (existsSync(local)) return readFileSync(local, 'utf8');
    // raw.githubusercontent y no jsDelivr: jsDelivr rechaza el repo de Abbott-Smith (403, pesa más de 50 MB).
    const res = await fetch(`https://raw.githubusercontent.com/${repo}/${sha}/${path}`);
    if (!res.ok) throw new Error(`HTTP ${res.status} en ${src}/${path}`);
    const text = await res.text();
    mkdirSync(dirname(local), { recursive: true });
    writeFileSync(local, text);
    return text;
}

// ── Reparto (gemelas en packages/domain/src/language-structure/lexiconArticle.ts) ──

/** Sin acentos ni espíritus, en minúscula. */
const base = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/**
 * El archivo de un lema griego: sus dos primeras letras sin marcas, en código
 * («ἀγάπη» → «3b1-3b3»). Por una sola letra, la α pesaba 160 KB comprimida.
 */
export const fragmentoGriego = (lema) => [...base(lema)].slice(0, 2).map((c) => c.codePointAt(0).toString(16)).join('-');
/**
 * El archivo de un Strong hebreo: de a 500 números («1254a» → «02»). Las
 * partículas que OSHB escribe con una letra («l» = לְ, «b» = בְּ) van juntas.
 */
export const fragmentoHebreo = (strong) => (/^\d/.test(strong) ? String(Math.floor(parseInt(strong, 10) / 500)).padStart(2, '0') : 'particulas');

// ── Del XML a partes y tramos ──

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodificar = (s) => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, e) => ENTIDADES[e]).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
        .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
const atributos = (s) => Object.fromEntries([...(s ?? '').matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1], decodificar(m[2])]));

/**
 * Qué es cada elemento: `tipo` del texto de adentro, `parte` si abre una
 * parte nueva (un sentido), `fuera` si su texto no se muestra.
 */
const ELEMENTOS = {
    as: (nombre, a) => {
        if (nombre === 'sense') return { parte: true, n: a.n };
        if (nombre === 're') return { parte: true };
        if (nombre === 'gloss') return { tipo: 'd' };
        if (nombre === 'orth') return { tipo: 'grc' };
        // El arameo va en letra hebrea.
        if (nombre === 'foreign') return { tipo: ['heb', 'arc'].includes(a['xml:lang']) ? 'he' : a['xml:lang'] === 'grc' ? 'grc' : 'i' };
        if (nombre === 'ref') return a.osisRef ? { tipo: 'ref', osis: a.osisRef } : {};
        if (nombre === 'emph' || nombre === 'hi') return { tipo: 'i' };
        // Conteo de apariciones y notas del transcriptor: no son texto del léxico.
        if (nombre === 'note') return { fuera: true };
        return {};
    },
    bdb: (nombre, a) => {
        if (nombre === 'sense') return { parte: true, n: a.n };
        if (nombre === 'def') return { tipo: 'd' };
        if (nombre === 'w') return { tipo: 'he' };
        if (nombre === 'ref') return a.r ? { tipo: 'ref', osis: a.r } : {};
        if (nombre === 'stem') return { tipo: 'b' };
        if (nombre === 'foreign' && a['xml:lang'] === 'grc') return { tipo: 'grc' };
        if (nombre === 'em' || nombre === 'foreign') return { tipo: 'i' };
        if (nombre === 'status' || nombre === 'page') return { fuera: true };
        return {};
    },
};

/**
 * Una entrada (el interior de `<entry>`) → partes. Cada `<sense>` abre una
 * parte con su número y su nivel (cuántos sentidos la contienen); el texto que
 * sigue al cierre de un sentido abre otra parte en el nivel de afuera.
 */
export function partesDeEntrada(xml, fuente) {
    const clasificar = ELEMENTOS[fuente];
    xml = xml
        .replace(/<!--[\s\S]*?-->/g, '')
        // La edición digital del BDB no transcribió el árabe, el siríaco…: pone el nombre del idioma. Se marca como nota.
        .replace(/(<foreign xml:lang="(?:ara|syr|gez|fas|peo)">)(Arabic|Syriac|Ethiopic|Persian)(<\/foreign>)/g, '$1[$2]$3');
    const partes = [];
    const pila = []; // { nombre, tipo?, osis?, fuera?, parte? }
    let sentidos = 0;
    let actual = null;
    let pendiente = { nivel: 0 };
    const abrirParte = (p) => { actual = null; pendiente = p; };
    const agregar = (tipo, texto, osis) => {
        if (!actual) {
            if (!texto.trim()) return;
            actual = { ...(pendiente.n ? { n: pendiente.n } : {}), nivel: pendiente.nivel, t: [] };
            partes.push(actual);
            texto = texto.trimStart();
        }
        const ultimo = actual.t[actual.t.length - 1];
        if (!tipo && typeof ultimo === 'string') actual.t[actual.t.length - 1] = ultimo + texto;
        else if (tipo && tipo !== 'ref' && Array.isArray(ultimo) && ultimo[0] === tipo) actual.t[actual.t.length - 1] = [tipo, ultimo[1] + texto];
        else actual.t.push(!tipo ? texto : tipo === 'ref' ? ['ref', texto, osis] : [tipo, texto]);
    };
    for (const m of xml.matchAll(/<(\/?)([\w:]+)([^>]*?)(\/?)>|([^<]+)/g)) {
        const [, cierra, nombre, attrs, vacio, texto] = m;
        if (texto !== undefined) {
            if (pila.some((e) => e.fuera)) continue;
            const limpio = decodificar(texto).replace(/\s+/g, ' ');
            const con = [...pila].reverse().find((e) => e.tipo);
            agregar(con?.tipo, limpio, con?.osis);
            continue;
        }
        if (vacio) continue;
        if (cierra) {
            const e = pila.pop();
            if (e?.parte) {
                if (e.nombre === 'sense') sentidos -= 1;
                abrirParte({ nivel: sentidos });
            }
            continue;
        }
        const c = clasificar(nombre, atributos(attrs));
        // Una cita dentro de una cita, o griego dentro de una remisión: manda el de adentro.
        pila.push({ nombre, ...c });
        if (c.parte) {
            if (nombre === 'sense') sentidos += 1;
            abrirParte({ nivel: nombre === 'sense' ? sentidos : 0, n: c.n });
        }
    }
    for (const p of partes) {
        // Los espacios de los dos lados de una etiqueta se juntan: uno solo.
        for (let i = 0; i < p.t.length; i += 1) {
            const tramo = p.t[i];
            const anterior = i ? p.t[i - 1] : null;
            const termina = anterior && / $/.test(typeof anterior === 'string' ? anterior : anterior[1]);
            const limpiar = (x) => x.replace(/ {2,}/g, ' ').replace(termina ? /^ / : /^$/, '');
            p.t[i] = typeof tramo === 'string' ? limpiar(tramo) : tramo[0] === 'ref' ? ['ref', limpiar(tramo[1]), tramo[2]] : [tramo[0], limpiar(tramo[1])];
        }
        p.t = p.t.filter((x) => (typeof x === 'string' ? x : x[1]) !== '');
        const u = p.t[p.t.length - 1];
        if (typeof u === 'string') p.t[p.t.length - 1] = u.trimEnd();
        if (p.t[p.t.length - 1] === '') p.t.pop();
    }
    // Una parte que es solo puntuación («.», «—») se pega a la anterior.
    const juntas = [];
    for (const p of partes) {
        if (!p.t.length) continue;
        const conLetra = p.t.some((x) => /[\p{L}\p{N}]/u.test(typeof x === 'string' ? x : x[1]));
        if (!conLetra && !p.n && juntas.length) juntas[juntas.length - 1].t.push(...p.t);
        else if (conLetra || p.n) juntas.push(p);
    }
    return juntas;
}

// ── Abbott-Smith ──

/**
 * Lemas de MorphGNT que Abbott-Smith escribe de otro modo y que la tabla del
 * proyecto (de 2016) no une: deponente en voz activa, iota suscrita, una
 * errata del marcado («ὄξύς»). Cada uno se verificó contra la entrada.
 * Seis lemas no tienen entrada en Abbott-Smith (ῥάπισμα, μόδιος, κατάβασις,
 * συγκαθίζω, καθοπλίζω, καθοράω): la ficha los deja con el enlace al LSJ.
 */
export const ALIAS_GRIEGO = {
    'ἀποκρίνομαι': 'ἀποκρίνω', 'σῴζω': 'σώζω', 'γεύομαι': 'γεύω', 'ὀξύς': 'ὄξύς', 'Τυχικός': 'Τύχικος',
    'Ἁριμαθαία': 'Ἀριμαθεία', 'εἰλικρίνεια': 'εἰλικρίνια', 'βδελύσσομαι': 'βδελύσσω', 'Ζηλωτής': 'ζηλωτής', 'Βαριωνᾶ': 'Βαριωνᾶς',
};

/** Lema de MorphGNT → entrada. Las claves del TEI traen sus números de Strong («ἅγιος|G40»). */
export function griego(xml, lookupsJs) {
    const entradas = {};
    for (const m of xml.matchAll(/<entry lemma="([^"]*)"[^>]*>([\s\S]*?)<\/entry>/g)) {
        const lema = decodificar(m[1]).split('|')[0].normalize('NFC');
        if (!lema || lema.startsWith('-')) continue;
        const partes = partesDeEntrada(m[2], 'as');
        // Dos entradas con el mismo lema (προερέω): se juntan en orden.
        entradas[lema] = entradas[lema] ? { ...entradas[lema], partes: [...entradas[lema].partes, ...partes] } : { id: lema, lema, estado: 'completa', partes };
    }
    // MorphGNT escribe algunos lemas distinto que Abbott-Smith: la tabla del proyecto los une.
    const claves = { ...Object.fromEntries(Object.keys(entradas).map((l) => [l, l])) };
    for (const [, gnt, as] of lookupsJs.matchAll(/"([^"]+)":\s*"([^"]+)"/g)) {
        const de = gnt.normalize('NFC');
        const a = as.normalize('NFC');
        if (entradas[a] && !claves[de]) claves[de] = a;
    }
    for (const [de, a] of Object.entries(ALIAS_GRIEGO)) {
        if (!entradas[a.normalize('NFC')]) throw new Error(`Alias ${de} → ${a}: Abbott-Smith no tiene esa entrada`);
        claves[de.normalize('NFC')] ??= a.normalize('NFC');
    }
    return { entradas, claves };
}

// ── BDB ──

const ESTADO_BDB = { done: 'completa', ref: 'completa', added: 'completa', base: 'esquema' };

/** Strong de OSHB con su letra («1254a») → entrada del BDB, siguiendo las remisiones. */
export function hebreo(bdbXml, indiceXml, augXml) {
    const crudo = {};
    for (const m of bdbXml.matchAll(/<entry id="([^"]+)"[^>]*>([\s\S]*?)<\/entry>/g)) {
        const cuerpo = m[2];
        const estado = /<status[^>]*>([^<]*)<\/status>/.exec(cuerpo)?.[1];
        const texto = cuerpo.replace(/<status[\s\S]*?<\/status>/, '').replace(/<[^>]+>/g, '');
        // Una remisión: «made», o una entrada sin definición ni citas que dice «v. X» (אַשְׁבֵּעַ v. שׁבע.).
        const esRemision = estado === 'made' || (!/<def\b/.test(cuerpo) && !/<ref\b/.test(cuerpo) && /\bv\.\s/.test(texto));
        const remite = esRemision ? /<w[^>]*\bsrc="([^"]+)"/.exec(cuerpo)?.[1] : undefined;
        crudo[m[1]] = { cuerpo, estado, remite };
    }
    const lemaDe = (id) => decodificar(/<w>([^<]+)<\/w>/.exec(crudo[id]?.cuerpo ?? '')?.[1] ?? '').trim();
    // «id. [a.be.ad]»: la fuente pone el id de la entrada donde va su palabra.
    const sinIds = (cuerpo) => cuerpo.replace(/<w([^>]*)\bsrc="([^"]+)"([^>]*)>\2<\/w>/g, (_, a, src, b) => {
        const lema = lemaDe(src);
        return lema ? `<w${a}src="${src}"${b}>${lema}</w>` : '';
    });
    const resolver = (id) => {
        // Si la cadena de remisiones no llega a una entrada, queda la primera que tenía texto propio.
        let respaldo = null;
        for (let saltos = 0, actual = id; actual && crudo[actual] && saltos < 4; saltos += 1) {
            const e = crudo[actual];
            if (ESTADO_BDB[e.estado] && !e.remite) return actual;
            if (ESTADO_BDB[e.estado]) respaldo ??= actual;
            actual = e.remite;
        }
        return respaldo;
    };
    const bdbDeIndice = {};
    for (const m of indiceXml.matchAll(/<entry id="([^"]+)">([\s\S]*?)<\/entry>/g)) {
        const bdb = /<xref[^>]*\bbdb="([^"]+)"/.exec(m[2])?.[1];
        if (bdb) bdbDeIndice[m[1]] = bdb;
    }
    const entradas = {};
    const claves = {};
    for (const [, aug, li] of augXml.matchAll(/<w aug="([^"]+)">([^<]+)<\/w>/g)) {
        const id = resolver(bdbDeIndice[li.trim()]);
        if (!id) continue;
        if (!entradas[id]) {
            entradas[id] = { id, lema: lemaDe(id), estado: ESTADO_BDB[crudo[id].estado], partes: partesDeEntrada(sinIds(crudo[id].cuerpo), 'bdb') };
        }
        claves[aug] = id;
    }
    return { entradas, claves };
}

/** `{ claves: clave → id, entradas: id → entrada }`, un archivo por fragmento. */
export function repartir({ entradas, claves }, fragmento) {
    const archivos = {};
    for (const [clave, id] of Object.entries(claves)) {
        const f = (archivos[fragmento(clave)] ??= { claves: {}, entradas: {} });
        f.claves[clave] = id;
        f.entradas[id] = entradas[id];
    }
    return archivos;
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const [asXml, lookups, bdbXml, liXml, augXml] = [
        ...(await Promise.all(SOURCES.abbottSmith.archivos.map((a) => descargar('abbottSmith', a)))),
        ...(await Promise.all(SOURCES.bdb.archivos.map((a) => descargar('bdb', a)))),
    ];
    const gr = griego(asXml, lookups);
    const he = hebreo(bdbXml, liXml, augXml);
    rmSync(OUT, { recursive: true, force: true });
    let bytes = 0;
    const cuenta = {};
    for (const [lang, datos, frag] of [['gr', gr, fragmentoGriego], ['he', he, fragmentoHebreo]]) {
        const archivos = repartir(datos, frag);
        for (const [nombre, contenido] of Object.entries(archivos)) {
            const ruta = join(OUT, lang, `${nombre}.json`);
            mkdirSync(dirname(ruta), { recursive: true });
            const json = JSON.stringify(contenido);
            bytes += Buffer.byteLength(json);
            writeFileSync(ruta, json);
        }
        cuenta[lang] = { claves: Object.keys(datos.claves).length, entradas: Object.keys(datos.entradas).length, archivos: Object.keys(archivos).sort() };
    }
    writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify({ version: 1, sources: SOURCES, attribution: ATRIBUCION, ...cuenta }, null, 2)}\n`);
    console.log(`gr: ${cuenta.gr.claves} claves, ${cuenta.gr.entradas} entradas · he: ${cuenta.he.claves} claves, ${cuenta.he.entradas} entradas · ${(bytes / 1024 / 1024).toFixed(1)} MB`);
}
