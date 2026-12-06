import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { leerLexicoDeLaPalabra, vaciarCacheDelLexico } from '../lexico/leerLexico';

const PUBLICO = resolve(__dirname, '../../../../web/public');
const BASE = 'https://sitio.test/language-data/v1';

/** El hosting, servido desde `packages/web/public`: sin red. */
const hosting = vi.fn(async (url: string) => {
    const ruta = resolve(PUBLICO, url.replace('https://sitio.test/', ''));
    if (!existsSync(ruta)) return new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } });
    return new Response(readFileSync(ruta, 'utf8'), { status: 200, headers: { 'content-type': 'application/json' } });
});
const leer = async (verseRef: string, word: string, lemma: string, language: 'greek' | 'hebrew') => {
    const r = await leerLexicoDeLaPalabra({ verseRef, word, lemma, language }, { fetchImpl: hosting, base: BASE });
    expect(r.fallo).toBe(false);
    return r.lectura;
};

beforeEach(() => {
    vaciarCacheDelLexico();
    hosting.mockClear();
});

/**
 * Los 38 análisis guardados en producción hasta 2026-12-06 (palabra y lema
 * tal como los escribió el asistente). Antes, 31 quedaban sin léxico.
 */
const PRODUCCION: ReadonlyArray<readonly [string, string, string, 'greek' | 'hebrew']> = [
    ['2 Pedro 2:20', 'Κυρίου', 'Κύριος', 'greek'], ['2 Pedro 2:1', 'αἱρέσεις', 'αἵρεσις', 'greek'],
    ['2 Pedro 3:18', 'αὐξάνετε', 'αὐξάνω', 'greek'], ['1 Corintios 7:29', 'γυναῖκας', 'γυνή', 'greek'],
    ['Juan 11:35', 'Ἐδάκρυσεν', 'δακρύω', 'greek'], ['2 Pedro 2:1', 'Δεσπότην', 'δεσπότης', 'greek'],
    ['Juan 11:4', 'δόξης', 'δόξα', 'greek'], ['Juan 1:1', 'θεὸς', 'θεός', 'greek'],
    ['1 Corintios 7:29', 'καιρὸς', 'καιρός', 'greek'], ['Juan 1:1', 'λόγος', 'λόγος', 'greek'],
    ['2 Pedro 3:10', 'λυθήσονται', 'λύω', 'greek'], ['2 Pedro 3:15', 'μακροθυμίαν', 'μακροθυμία', 'greek'],
    ['2 Timoteo 2:8', 'Μνημόνευε', 'μνημονεύω', 'greek'], ['2 Timoteo 2:5', 'νομίμως', 'νομίμως', 'greek'],
    ['2 Pedro 3:4', 'παρουσίας', 'παρουσία', 'greek'], ['Juan 11:15', 'πιστεύσητε', 'πιστεύω', 'greek'],
    ['Juan 11:33', 'πνεύματι', 'πνεῦμα', 'greek'], ['Juan 1:1', 'πρὸς', 'πρός', 'greek'],
    ['2 Pedro 2:1-3', 'ψευδοδιδάσκαλοι', 'ψευδοδιδάσκαλος', 'greek'], ['2 Pedro 2:1', 'ψευδοδιδάσκαλοι', 'ψευδοδιδάσκαλος', 'greek'],
    ['2 Pedro 2:1-3', 'ἀγοράσαντα', 'ἀγοράζω', 'greek'], ['2 Pedro 2:1', 'ἀπώλειαν', 'ἀπώλεια', 'greek'], ['2 Pedro 2:1', 'ἀπώλειαν', 'ἀπώλεια', 'greek'],
    ['2 Pedro 2:5', 'ἀσεβῶν', 'ἀσεβής', 'greek'], ['Juan 11:4', 'ἀσθένεια', 'ἀσθένεια', 'greek'],
    ['2 Pedro 2:19', 'ἐλευθερίαν', 'ἐλευθερία', 'greek'], ['Juan 11:33', 'ἐνεβριμήσατο', 'ἐμβριμάομαι', 'greek'],
    ['2 Pedro 3:3', 'ἐμπαῖκται', 'ἐμπαίκτης', 'greek'], ['2 Timoteo 2:8', 'Ἰησοῦν Χριστὸν', 'Ἰησοῦς Χριστός', 'greek'],
    ['2 Pedro 2:9', 'ῥύεσθαι', 'ῥύομαι', 'greek'], ['Rut 1:16', 'אֱלֹהַיִךְ', 'אֱלֹהִים', 'hebrew'],
    ['Jonás 1:3', 'לִבְרֹחַ', 'בָּרַח', 'hebrew'], ['Jonás 1:16', 'זֶבַח', 'זֶבַח', 'hebrew'],
    ['Jonás 1:1', 'יְהוָה', 'יְהוָה', 'hebrew'], ['Salmos 23:1', 'יְהוָה', 'יְהוָה', 'hebrew'],
    ['Jonás 1:16', 'יָרֵא', 'יָרֵא', 'hebrew'], ['Rut 1:16', 'עַמֵּךְ', 'עַם', 'hebrew'],
    ['Jonás 1:3', 'מִלִּפְנֵי', 'פָּנֶה', 'hebrew'],
];

describe('leerLexicoDeLaPalabra — los 38 casos de producción', () => {
    it('todos llegan a su entrada, por el lema del texto', async () => {
        expect(PRODUCCION).toHaveLength(38);
        const sin: string[] = [];
        for (const [ref, word, lemma, lang] of PRODUCCION) {
            const r = await leer(ref, word, lemma, lang);
            if (!r) sin.push(`${ref} ${word}`);
            else expect(r.fuente).toBe(lang === 'greek' ? 'abbott-smith' : 'bdb');
        }
        expect(sin).toEqual([]);
    });

    it('el lema sale del texto aunque el asistente lo escriba mal', async () => {
        expect((await leer('2 Pedro 2:20', 'Κυρίου', 'Κύριος', 'greek'))).toMatchObject({ claves: ['κύριος'], ubicadaPor: 'forma' });
        // El texto dice λυθήσεται: se ubica por el lema dentro del versículo.
        expect((await leer('2 Pedro 3:10', 'λυθήσονται', 'λύω', 'greek'))).toMatchObject({ claves: ['λύω'], ubicadaPor: 'lema' });
        // El asistente dio el lema, no la forma (וַיִּירְאוּ): el BDB del 3372 dice יָרֵא.
        expect((await leer('Jonás 1:16', 'יָרֵא', 'יָרֵא', 'hebrew'))).toMatchObject({ claves: ['3372'], ubicadaPor: 'lema', estado: 'esquema' });
        // Dos palabras: las dos entradas.
        expect((await leer('2 Timoteo 2:8', 'Ἰησοῦν Χριστὸν', 'Ἰησοῦς Χριστός', 'greek'))?.claves).toEqual(['Ἰησοῦς', 'Χριστός']);
        // Los prefijos (מִן, לְ) no se buscan: solo el sustantivo.
        expect((await leer('Jonás 1:3', 'מִלִּפְנֵי', 'פָּנֶה', 'hebrew'))?.claves).toEqual(['6440']);
    });

    it('el texto para el asistente lleva el rótulo honesto de cada entrada', async () => {
        const gr = await leer('Juan 1:1', 'λόγος', 'λόγος', 'greek');
        expect(gr?.texto).toMatch(/^\[Abbott-Smith \(1922\) — entrada completa\]\nλόγος/);
        expect(gr!.texto.length).toBeLessThan(3200);
        const he = await leer('Rut 1:16', 'עַמֵּךְ', 'עַם', 'hebrew');
        expect(he?.texto).toMatch(/^\[BDB \(1906\) — ESQUEMA DE SENTIDOS \(esta entrada no trae citas\)\]\n/);
    });
});

describe('leerLexicoDeLaPalabra — casos de la revisión adversarial', () => {
    it('palabras parecidas: la forma exacta gana (ἓν «uno», no ἐν «en»; פֶּרֶץ sustantivo, no el verbo)', async () => {
        expect((await leer('1 Corintios 12:13', 'ἓν', 'εἷς', 'greek'))?.claves).toEqual(['εἷς']);
        expect((await leer('1 Crónicas 13:11', 'פֶּרֶץ', 'פֶּרֶץ', 'hebrew'))?.claves).toEqual(['6556']);
    });

    it('cita sin versículo («Juan 1») y varias citas («Rut 1:16; Juan 1:1»): busca en el capítulo y en cada cita', async () => {
        expect((await leer('Juan 1', 'λόγος', 'λόγος', 'greek'))).toMatchObject({ claves: ['λόγος'], ubicadaPor: 'capitulo' });
        expect((await leer('Rut 1:16; Juan 1:1', 'λόγος', 'λόγος', 'greek'))?.claves).toEqual(['λόγος']);
    });

    it('frase con artículo («ὁ λόγος»): el sustantivo, no el artículo', async () => {
        expect((await leer('Juan 1:1', 'ὁ λόγος', 'λόγος', 'greek'))?.claves).toEqual(['λόγος']);
    });
});

describe('leerLexicoDeLaPalabra — sin léxico, sin bloquear', () => {
    it('referencia que no se entiende, libro del otro testamento o palabra que no está: null', async () => {
        expect(await leer('el pasaje', 'λόγος', 'λόγος', 'greek')).toBeNull();
        expect(await leer('Rut 1:16', 'λόγος', 'λόγος', 'greek')).toBeNull();
        expect(await leer('Juan 1:1', 'χαρά', 'χαρά', 'greek')).toBeNull();
    });

    it('la red falla: sin lectura, con `fallo` (el análisis no se guarda) y no lanza; el fallo no queda en la caché', async () => {
        const caida = vi.fn(async () => { throw new Error('sin red'); });
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const r = await leerLexicoDeLaPalabra({ verseRef: 'Juan 1:1', word: 'λόγος', lemma: 'λόγος', language: 'greek' }, { fetchImpl: caida, base: BASE });
        expect(r).toEqual({ lectura: null, fallo: true });
        expect(await leer('Juan 1:1', 'λόγος', 'λόγος', 'greek')).not.toBeNull();
    });

    it('el hosting no responde: `fallo` dentro del plazo, sin colgar el análisis', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const colgado = vi.fn(() => new Promise<Response>(() => {}));
        const inicio = Date.now();
        const r = await leerLexicoDeLaPalabra({ verseRef: 'Juan 1:1', word: 'λόγος', lemma: 'λόγος', language: 'greek' }, { fetchImpl: colgado, base: BASE, plazoMs: 50 });
        expect(r).toEqual({ lectura: null, fallo: true });
        expect(Date.now() - inicio).toBeLessThan(1000);
    });

    it('el hosting devuelve index.html (ruta inexistente): sin lectura, y no es fallo (no hay datos)', async () => {
        expect(await leerLexicoDeLaPalabra({ verseRef: 'Juan 1:1', word: 'λόγος', lemma: 'λόγος', language: 'greek' }, { fetchImpl: hosting, base: 'https://sitio.test/otra' })).toEqual({ lectura: null, fallo: false });
    });

    it('el capítulo y el archivo del léxico se piden una sola vez por instancia', async () => {
        await leer('Juan 1:1', 'λόγος', 'λόγος', 'greek');
        await leer('Juan 1:1', 'θεὸς', 'θεός', 'greek');
        const pedidos = hosting.mock.calls.map((c) => c[0]);
        expect(pedidos.filter((u) => u.endsWith('/gr/JHN/1.json'))).toHaveLength(1);
    });
});
