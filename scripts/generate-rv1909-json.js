#!/usr/bin/env node
/**
 * Genera `packages/mobile/assets/bible/rv1909.json`: la Reina-Valera 1909 para
 * la app de tablet, con la misma forma y los mismos ids de libro que tenía la
 * RVR1960 (`gn`, `jn` = Jonás, `jo` = Juan…), para que el resto del código de
 * la Biblia no cambie.
 *
 * Por qué la 1909: la RVR1960 tiene derechos (© SBU 1988) y la app trae la
 * Biblia entera adentro; la 1909 es de dominio público. Decisión del fundador
 * del 2026-12-15, hasta tener la licencia de la 1960.
 *
 * Fuente: eBible.org, «spaRV1909», archivo de un versículo por línea
 * (https://ebible.org/Scriptures/spaRV1909_vpl.zip → spaRV1909_vpl.txt).
 *
 * Uso: node scripts/generate-rv1909-json.js <ruta a spaRV1909_vpl.txt>
 *
 * Qué limpia del texto de la fuente:
 * - Los corchetes de las palabras que agregaron los traductores
 *   («las aguas que [están] debajo»): en el impreso iban en cursiva y para
 *   leer en voz alta molestan. Se quitan los corchetes, no las palabras.
 * - La capitular: el impreso abre cada capítulo con la primera palabra en
 *   mayúsculas («EN el principio», «Y ACONTECIÓ»). Se pasa a minúsculas,
 *   con mayúscula inicial si empieza la oración o si la palabra es un nombre
 *   propio en el resto del texto («Y SARAI» → «Y Sarai»). Las mayúsculas
 *   fuera del versículo 1 son del original («JEHOVÁ, JUSTICIA NUESTRA») y se
 *   dejan.
 * No toca la ortografía de 1909 («fué», «á», «crió»): es la del texto.
 */
const fs = require('fs');
const path = require('path');

const CANON_TO_RVR_ID = {
    GEN: 'gn', EXO: 'ex', LEV: 'lv', NUM: 'nm', DEU: 'dt', JOS: 'js', JDG: 'jud', RUT: 'rt',
    '1SA': '1sm', '2SA': '2sm', '1KI': '1kgs', '2KI': '2kgs', '1CH': '1ch', '2CH': '2ch',
    EZR: 'ezr', NEH: 'ne', EST: 'et', JOB: 'job', PSA: 'ps', PRO: 'prv', ECC: 'ec', SOL: 'so',
    ISA: 'is', JER: 'jr', LAM: 'lm', EZE: 'ez', DAN: 'dn', HOS: 'ho', JOE: 'jl', AMO: 'am',
    OBA: 'ob', JON: 'jn', MIC: 'mi', NAH: 'na', HAB: 'hk', ZEP: 'zp', HAG: 'hg', ZEC: 'zc',
    MAL: 'ml', MAT: 'mt', MAR: 'mk', LUK: 'lk', JOH: 'jo', ACT: 'act', ROM: 'rm', '1CO': '1co',
    '2CO': '2co', GAL: 'gl', EPH: 'eph', PHI: 'ph', COL: 'col', '1TH': '1ts', '2TH': '2ts',
    '1TI': '1ti', '2TI': '2ti', TIT: 'tit', PHM: 'phm', HEB: 'hb', JAM: 'jm', '1PE': '1pe',
    '2PE': '2pe', '1JO': '1jo', '2JO': '2jo', '3JO': '3jo', JUD: 'jd', REV: 're',
};

const UPPER = 'A-ZÁÉÍÓÚÑÜÂÊÎÔÛ';
const LETTER = 'A-Za-zÁÉÍÓÚÑÜÂÊÎÔÛáéíóúñüâêîôû';
const CAPS_RUN = new RegExp(`(?<![${LETTER}])[${UPPER}]{2,}(?:\\s+[${UPPER}]{2,})*(?![${LETTER}])`);
const WORD = new RegExp(`[${LETTER}]+`, 'g');

/**
 * Aperturas que la regla no alcanza, corregidas a mano. Si la fuente cambia
 * y el texto de origen ya no está, el script falla en vez de pasarlas por alto.
 */
const CORRECCIONES = [
    // Dos capitulares seguidas: la letra hebrea y la primera palabra. La letra
    // queda en mayúsculas como las demás estrofas («BETH.», «NUN.»).
    { id: 'ps', c: 119, de: 'Aleph. BIENAVENTURADOS', a: 'ALEPH. Bienaventurados' },
    // La fuente trae «Y El» donde el impreso tenía la capitular «Y EL».
    { id: 'jud', c: 2, de: 'Y El ángel', a: 'Y el ángel' },
    // Capitular de una sola letra («Y Á SUS»): la regla pide dos.
    { id: 'lk', c: 17, de: 'Y Á sus', a: 'Y á sus' },
    // Capitular dentro del capítulo: el relato empieza después del prólogo.
    { id: 'lk', c: 1, v: 5, de: 'HUBO en los días', a: 'Hubo en los días' },
];

/** Sin tildes ni circunflejos: «ACHAB» de la capitular es el «Achâb» del resto del texto. */
const fold = (w) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const capitalize = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

function readVpl(file) {
    const books = new Map();
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        const m = /^(\w+) (\d+):(\d+) (.*)$/.exec(line);
        if (!m) throw new Error(`Línea que no se entiende: ${line.slice(0, 80)}`);
        const [, book, c, v, text] = m;
        if (!CANON_TO_RVR_ID[book]) throw new Error(`Libro desconocido: ${book}`);
        if (!books.has(book)) books.set(book, []);
        const chapters = books.get(book);
        const ci = Number(c) - 1;
        chapters[ci] ??= [];
        if (Number(v) !== chapters[ci].length + 1) throw new Error(`Versículo fuera de orden: ${book} ${c}:${v}`);
        chapters[ci].push(text);
    }
    return books;
}

/** Cuántas veces aparece cada palabra con mayúscula inicial y cuántas en minúscula, fuera de los v1. */
function lexicon(books) {
    const cap = new Map();
    const low = new Map();
    for (const chapters of books.values())
        for (const chapter of chapters)
            chapter.forEach((text, i) => {
                if (i === 0) return;
                // La primera palabra de una oración no dice nada sobre si es nombre propio.
                const words = text.replace(/(^|[.:;?!]\s+)\S+/g, '$1').match(WORD) ?? [];
                for (const w of words) {
                    const k = fold(w);
                    if (w === capitalize(w)) cap.set(k, (cap.get(k) ?? 0) + 1);
                    else if (w === w.toLowerCase()) low.set(k, (low.get(k) ?? 0) + 1);
                }
            });
    return (w) => (cap.get(fold(w)) ?? 0) > (low.get(fold(w)) ?? 0);
}

function fixDropCap(text, isProperNoun) {
    const run = CAPS_RUN.exec(text);
    if (!run) return text;
    const before = text.slice(0, run.index);
    // Empieza oración: al principio, o después de un punto —«Salmo de David.
    // ¡OH Jehová»—, aunque en medio haya un signo de apertura.
    const sentenceStart = /^[\s¿¡«(]*$/.test(before) || /[.:;?!]\s*[¿¡«(]*$/.test(before);
    const words = run[0].split(/\s+/).map((w, i) =>
        (i === 0 && sentenceStart) || isProperNoun(w) ? capitalize(w) : w.toLowerCase(),
    );
    return before + words.join(' ') + text.slice(run.index + run[0].length);
}

/**
 * Las epístolas terminan con una suscripción del impreso de 1909 —«Amén.
 * Escrita de Roma á los Efesios por Tichîco»—: dice dónde se habría escrito
 * la carta, no es texto bíblico, y la RVR1960 no la trae. Se corta después
 * del «Amén.» del último versículo.
 */
const CON_SUSCRIPCION = ['ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHI', 'COL', '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB'];

function dropSubscription(book, chapters) {
    if (!CON_SUSCRIPCION.includes(book)) return;
    const last = chapters[chapters.length - 1];
    const i = last.findLastIndex((t) => t.trim() !== '');
    const cut = last[i].indexOf('Amén.');
    const tail = cut < 0 ? '' : last[i].slice(cut + 'Amén.'.length);
    if (!/(escrita|enviada|A Tito|A Filemón)/i.test(tail)) throw new Error(`${book}: no encuentro la suscripción`);
    last[i] = last[i].slice(0, cut + 'Amén.'.length);
}

// --- Numeración --------------------------------------------------------------
//
// La fuente numera algunos pasajes como el hebreo y no como las Biblias en
// castellano: su «Jonás 2:1» es el «Jonás 1:17» de la RVR1960, su «1 Samuel
// 24:1» es el 23:29, y así en Job 38–41, Números 12–13, 1 Reyes 22, Oseas
// 11–12 y otros. Para que la estructura de los capítulos cuadre, deja huecos
// vacíos y junta dos versículos en uno al final del capítulo.
//
// Los pastores citan con la numeración de la RVR1960 —los sermones están
// escritos así—, y la tablet abre esas citas: con la de la fuente, «Jonás
// 2:1» mostraría el pez en vez de la oración. Así que el texto de la 1909 se
// reparte en la numeración de la RVR1960, libro por libro, alineando cada
// versículo con el de la 1960 por las palabras que comparten. El texto es
// todo de la 1909; de la 1960 sólo se toma dónde empieza cada versículo.

const palabras = (t) => new Set(fold(t).match(/[a-zñ]{3,}/g) ?? []);

function parecido(a, b) {
    if (!a.size || !b.size) return 0;
    let comunes = 0;
    for (const w of a) if (b.has(w)) comunes += 1;
    return comunes / (a.size + b.size - comunes);
}

const cuenta = (t) => (t.match(/\S+/g) ?? []).length;

/**
 * El mejor reparto de un versículo de la fuente en `refs.length` versículos de
 * la referencia, cortando sólo en signos de puntuación. La fuente llega a
 * juntar nueve en uno (Job 39:30).
 */
function mejorReparto(texto, refs) {
    const cortes = [0];
    const re = /[,.:;?!]\s+/g;
    for (let m; (m = re.exec(texto)); ) cortes.push(m.index + m[0].length);
    cortes.push(texto.length);
    const k = refs.length;
    const p = cortes.length;
    if (p - 1 < k) return null;
    // mejor[x][c]: los primeros x trozos terminan en el corte c.
    const mejor = Array.from({ length: k + 1 }, () => new Array(p).fill(null));
    mejor[0][0] = { valor: 0, prev: -1 };
    for (let x = 1; x <= k; x++)
        for (let c = x; c < p; c++) {
            if (x === k && c !== p - 1) continue;
            for (let a = x - 1; a < c; a++) {
                const base = mejor[x - 1][a];
                if (!base) continue;
                const trozo = texto.slice(cortes[a], cortes[c]).trim();
                if (!trozo) continue;
                const valor = base.valor + parecido(palabras(trozo), refs[x - 1]);
                if (!mejor[x][c] || valor > mejor[x][c].valor) mejor[x][c] = { valor, prev: a };
            }
        }
    const fin = mejor[k][p - 1];
    if (!fin) return null;
    const partes = [];
    for (let x = k, c = p - 1; x > 0; x--) {
        const a = mejor[x][c].prev;
        partes.unshift(texto.slice(cortes[a], cortes[c]).trim());
        c = a;
    }
    return { valor: fin.valor, partes };
}

const BANDA = 60;
const COSTO_CAMBIO = 0.15;
const PARTES_MAX = 10;

/**
 * Reparte `fuente` (versículos de la 1909, en orden, sin huecos) en la forma
 * de `referencia` (capítulos de la RVR1960). Programación dinámica con tres
 * pasos: uno a uno, uno de la fuente partido en dos, y dos de la fuente
 * juntados en uno. Partir o juntar cuesta, así que sólo se elige cuando las
 * palabras lo justifican.
 */
function alinear(fuente, referencia) {
    const ref = referencia.flat();
    const n = fuente.length;
    const m = ref.length;
    const F = fuente.map(palabras);
    const R = ref.map(palabras);
    const largoF = fuente.map(cuenta);
    const largoR = ref.map(cuenta);
    const clave = (i, j) => i * (m + 1) + j;
    const puntaje = new Map([[clave(0, 0), 0]]);
    const desde = new Map();
    const probar = (i, j, valor, paso) => {
        const k = clave(i, j);
        if (!puntaje.has(k) || valor > puntaje.get(k)) {
            puntaje.set(k, valor);
            desde.set(k, paso);
        }
    };
    for (let i = 0; i <= n; i++) {
        for (let j = Math.max(0, i - BANDA); j <= Math.min(m, i + BANDA); j++) {
            const k = clave(i, j);
            if (!puntaje.has(k)) continue;
            const v = puntaje.get(k);
            if (i < n && j < m) probar(i + 1, j + 1, v + parecido(F[i], R[j]), { di: 1, dj: 1 });
            // Partir en k: en dos siempre se prueba; en más, sólo si el
            // versículo de la fuente es bastante más largo que el de la 1960.
            for (let k = 2, suma = largoR[j]; k <= PARTES_MAX && i < n && j + k - 1 < m; k++) {
                suma += largoR[j + k - 1];
                if (k > 2 && largoF[i] < 0.6 * suma) break;
                const reparto = mejorReparto(fuente[i], R.slice(j, j + k));
                if (reparto) probar(i + 1, j + k, v + reparto.valor - COSTO_CAMBIO * (k - 1), { di: 1, dj: k, partes: reparto.partes });
            }
            if (i + 1 < n && j < m) {
                const junto = `${fuente[i]} ${fuente[i + 1]}`;
                probar(i + 2, j + 1, v + parecido(palabras(junto), R[j]) - COSTO_CAMBIO, { di: 2, dj: 1, partes: [junto] });
            }
        }
    }
    if (!puntaje.has(clave(n, m))) throw new Error('No se pudo alinear el libro');
    const salida = new Array(m);
    const cambios = [];
    for (let i = n, j = m; i > 0 || j > 0; ) {
        const paso = desde.get(clave(i, j));
        i -= paso.di;
        j -= paso.dj;
        const partes = paso.partes ?? [fuente[i]];
        partes.forEach((t, x) => (salida[j + x] = t));
        if (paso.di !== 1 || paso.dj !== 1) cambios.push(j);
    }
    // De vuelta a capítulos con la forma de la referencia.
    let cursor = 0;
    const capitulos = referencia.map((cap) => {
        const trozo = salida.slice(cursor, cursor + cap.length);
        cursor += cap.length;
        return trozo;
    });
    return { capitulos, cambios: cambios.length };
}

function main() {
    const input = process.argv[2];
    const referencia = process.argv[3] ?? path.join(__dirname, '..', 'packages/web/src/assets/bible/rvr1960.json');
    if (!input) {
        console.error('Uso: node scripts/generate-rv1909-json.js <spaRV1909_vpl.txt> [rvr1960.json]');
        process.exit(1);
    }
    const books = readVpl(input);
    if (books.size !== 66) throw new Error(`Se esperaban 66 libros y hay ${books.size}`);
    const isProperNoun = lexicon(books);
    const rvr = new Map(
        JSON.parse(fs.readFileSync(referencia, 'utf8').replace(/^﻿/, '')).map((b) => [b.id, b.chapters]),
    );

    // Limpieza, en la numeración de la fuente.
    for (const [book, chapters] of books) {
        chapters.forEach((chapter, c) =>
            chapter.forEach((text, i) => {
                let clean = text.replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim();
                if (i === 0 && clean) clean = fixDropCap(clean, isProperNoun);
                chapter[i] = clean;
            }),
        );
        for (const fix of CORRECCIONES.filter((f) => CANON_TO_RVR_ID[book] === f.id)) {
            const v = (fix.v ?? 1) - 1;
            const texto = chapters[fix.c - 1][v];
            if (!texto.startsWith(fix.de)) throw new Error(`Corrección sin su texto de origen: ${fix.id} ${fix.c}:${v + 1}`);
            chapters[fix.c - 1][v] = fix.a + texto.slice(fix.de.length);
        }
        dropSubscription(book, chapters);
    }

    const out = [];
    let verses = 0;
    let movidos = 0;
    for (const [book, chapters] of books) {
        const id = CANON_TO_RVR_ID[book];
        const fuente = chapters.flat().filter((t) => t !== '');
        const { capitulos, cambios } = alinear(fuente, rvr.get(id));
        // Repartir no puede perder ni repetir texto: el libro entero, igual.
        const plano = (xs) => xs.join(' ').replace(/\s+/g, ' ').trim();
        if (plano(capitulos.flat()) !== plano(fuente)) throw new Error(`${id}: el reparto cambió el texto`);
        if (capitulos.flat().some((t) => !t)) throw new Error(`${id}: quedó un versículo vacío`);
        if (cambios) console.log(`  ${id}: ${cambios} versículo(s) repartidos distinto que en la fuente`);
        movidos += cambios;
        verses += capitulos.reduce((n, c) => n + c.length, 0);
        out.push({ id, chapters: capitulos });
    }
    const target = path.join(__dirname, '..', 'packages/mobile/assets/bible/rv1909.json');
    fs.writeFileSync(target, JSON.stringify(out));
    console.log(`${out.length} libros, ${verses} versículos (${movidos} repartidos) → ${path.relative(process.cwd(), target)}`);
}

main();
