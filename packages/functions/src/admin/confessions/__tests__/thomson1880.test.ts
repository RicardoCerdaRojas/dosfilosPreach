import { describe, expect, it } from 'vitest';
import diplomatico from '../data/es/thomson-1880-diplomatico.json';
import generadoWcf from '../data/es/westminster-confession-american.json';
import generadoWsc from '../data/es/westminster-shorter-catechism.json';
import { ACENTOS_POR_SECCION, ERRATAS, FORMAS, MAS_ES_PERO, aplicarErratas, ortografiaActual } from '../../../../scripts/confesiones/ortografiaActual';
import { EDICION_CATECISMO, EDICION_CONFESION, SUPRESIONES, actual, catecismo, comaGastada, confesion, sinGuiones, sinLlamadas, titulosPorCapitulo } from '../../../../scripts/confesiones/thomson1880';
import { loadLocalSeed, spanishEdition } from '../loader';
import { refsDeTexto } from '../../../library/pasajes/refsDeTexto';
import { LIBROS_EN_ESPANOL, NOMBRE_ESPANOL, NOMBRE_INGLES, libroEnEspanol, textoDePrueba } from '../../../../scripts/confesiones/librosDeConfesiones';

type Fuente = { confesion: Array<{ ref: string; texto?: string; titulo?: string; paginasPdf: number[] }>; catecismo: Array<{ ref: string; pregunta?: string; respuesta?: string; paginasPdf: number[] }> };
const fuente = diplomatico as unknown as Fuente;

/** Sin acentos ni mayúsculas, para comparar «la misma palabra». */
const plano = (w: string) => w.normalize('NFD').replace(/[̀-́̈]/g, '').normalize('NFC').toLowerCase();
const palabras = (t: string) => (t.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g) ?? []).map(plano);

describe('ortografía actual', () => {
    it('reglas: «á» suelta, «-cion», «El» pronombre, «mas» según el sentido', () => {
        expect(ortografiaActual('x', 'á Dios ó al hombre')).toBe('a Dios o al hombre');
        expect(ortografiaActual('x', 'la salvacion y las oraciones')).toBe('la salvación y las oraciones');
        expect(ortografiaActual('x', 'descansan en El, y El es Dios. El Espíritu Santo. El hombre')).toBe('descansan en Él, y Él es Dios. El Espíritu Santo. El hombre');
        expect(ortografiaActual('x', 'El es la sola fuente')).toBe('Él es la sola fuente');
        expect(ortografiaActual('8.2', 'mas sin pecado, el mas sabio')).toBe('mas sin pecado, el más sabio');
        expect(ortografiaActual('8.2', 'Tambien la fé')).toBe('También la fe');
        expect(ortografiaActual('x', 'la religion y la reunion')).toBe('la religión y la reunión');
        expect(ortografiaActual('x', 'RELIGION y guion')).toBe('RELIGIÓN y guion');
        // Un título no pasa por «Él»: «El pecado» es artículo.
        expect(ortografiaActual('6.1', 'La caída; El pecado', { titulo: true })).toBe('La caída; El pecado');
    });

    it('los acentos por sección solo ponen o quitan tildes', () => {
        for (const e of ACENTOS_POR_SECCION) expect(plano(e.a), e.ref).toBe(plano(e.de));
    });

    it('cada «mas» que es «pero» existe en el texto', () => {
        const textos = new Map([...fuente.confesion.map((s) => [s.ref, s.texto ?? '']), ...fuente.catecismo.map((s) => [s.ref, `${s.pregunta} ${s.respuesta}`])] as Array<[string, string]>);
        for (const clave of MAS_ES_PERO) {
            const [ref, n] = clave.split('#');
            const veces = (textos.get(ref!) ?? '').match(/\bmas\b/gi)?.length ?? 0;
            expect(veces, clave).toBeGreaterThanOrEqual(Number(n));
        }
    });

    it('cada errata aparece una sola vez en su sección y se usa', () => {
        const refs = new Set([...fuente.confesion, ...fuente.catecismo].map((s) => s.ref));
        for (const e of ERRATAS) expect(refs.has(e.ref), `${e.ref} ${e.de}`).toBe(true);
        for (const s of fuente.confesion) expect(() => aplicarErratas(s.ref, s.texto!), s.ref).not.toThrow();
        for (const s of fuente.catecismo) expect(() => aplicarErratas(s.ref, `${s.pregunta} || ${s.respuesta}`), s.ref).not.toThrow();
        // Una errata que ya no está en el texto (porque se corrigió la lectura) tiene que avisar.
        expect(() => aplicarErratas('4.2', 'del árbol de la vida')).toThrow(/aparece 0 veces/);
        // Palabra entera: «quo» no toca «quorum».
        expect(aplicarErratas('Q107', 'el quorum, aquo y quo')).toBe('el quorum, aquo y que');
        // Dos veces es ambiguo: no se sabe cuál es la errata.
        expect(() => aplicarErratas('4.2', 'árbel y árbel')).toThrow(/aparece 2 veces/);
    });

    it('una errata no agrega ni quita palabras (salvo «sopretexto», que son dos)', () => {
        for (const e of ERRATAS) {
            if (e.de === 'sopretexto') continue;
            expect(palabras(e.a).length, `${e.ref} ${e.de}`).toBe(palabras(e.de).length);
        }
    });

    it('no cambia palabras fuera de las erratas y la tabla: cada palabra de 1880 es la de hoy, sin tildes, o su forma en FORMAS', () => {
        const pares = [
            ...fuente.confesion.map((s) => [s.ref, s.texto!] as const),
            ...fuente.catecismo.map((s) => [s.ref, `${s.pregunta} || ${s.respuesta}`] as const),
        ];
        for (const [ref, t] of pares) {
            const crudas = sinGuiones(sinLlamadas(aplicarErratas(ref, t))).match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g) ?? [];
            const esperadas = crudas.flatMap((w) => (Object.hasOwn(FORMAS, w.toLowerCase()) ? palabras(FORMAS[w.toLowerCase()]!) : [plano(w)]));
            expect(palabras(actual(ref, t)), ref).toEqual(esperadas);
        }
    });

    it('lo de 1880 que ya no se escribe así no queda en ninguna sección', () => {
        const todo = [...fuente.confesion.map((s) => actual(s.ref, s.texto!)), ...fuente.catecismo.map((s) => actual(s.ref, `${s.pregunta} ${s.respuesta}`))].join(' ');
        for (const viejo of [' á ', ' ó ', ' fé', 'fué ', 'salvacion', 'tambien', 'Jesu-Cristo', '(1)', '[1]', 'hácia', 'entónces']) {
            expect(todo.includes(viejo), viejo).toBe(false);
        }
    });

    it('una coma gastada (punto y la frase sigue en minúscula) es coma; la lista de libros de 1.2 no se toca', () => {
        expect(comaGastada('2.2', 'toda criatura. de modo que')).toBe('toda criatura, de modo que');
        expect(comaGastada('1.2', 'Zacarías. y Malaquías')).toBe('Zacarías. y Malaquías');
        expect(comaGastada('2.2', 'Dios. El es')).toBe('Dios. El es');
    });

    it('«mas» queda como «pero» solo donde se listó: 11 veces', () => {
        const wcf = confesion(fuente.confesion).map((s) => s.text);
        const wsc = catecismo(fuente.catecismo).map((s) => s.text);
        expect([...wcf, ...wsc].join(' ').match(/\bmas\b/gi)).toHaveLength(MAS_ES_PERO.size);
        expect(wcf.find((t) => t.startsWith('No hay más que un Dios'))).toMatch(/el más sabio/);
    });

    it('llamadas: se quitan y la puntuación que traían adentro se conserva solo si hace falta', () => {
        expect(sinLlamadas('en la palabra (1:) ni pueden')).toBe('en la palabra: ni pueden');
        expect(sinLlamadas('puede suponer; (I.) sin embargo')).toBe('puede suponer; sin embargo');
        expect(sinLlamadas('verdad (4). Y')).toBe('verdad. Y');
        expect(sinLlamadas('suponer; (1:) sin embargo')).toBe('suponer; sin embargo');
        expect(sinLlamadas('Dios [12] A El')).toBe('Dios A El');
        expect(sinLlamadas('permitir (*) el pecado')).toBe('permitir el pecado');
        expect(sinLlamadas('humillarlos; (1); y')).toBe('humillarlos; y');
        expect(sinLlamadas('fin, (2). Y')).toBe('fin. Y');
    });
});

describe('Westminster en español (Monterey, 1880)', () => {
    const wcf = confesion(fuente.confesion);
    const wsc = catecismo(fuente.catecismo);

    it('mismas secciones que el inglés: 171 de la Confesión americana y 107 del Catecismo Menor', () => {
        expect(wcf.map((s) => s.sectionReference)).toEqual(loadLocalSeed('westminster-confession-american')!.sections.map((s) => s.sectionReference));
        expect(wsc.map((s) => s.sectionReference)).toEqual(loadLocalSeed('westminster-shorter-catechism')!.sections.map((s) => s.sectionReference));
    });

    it('quita lo que quitaron 1887 y 1903, con nota, como el inglés', () => {
        expect(SUPRESIONES.map((s) => s.ref)).toEqual(['22.3', '24.4', '25.6']);
        const s = (r: string) => wcf.find((x) => x.sectionReference === r)!;
        expect(s('25.6').text).toBe('No hay otra cabeza de la iglesia sino el Señor Jesucristo. Ni puede el papa de Roma ser la cabeza de ella en ningún sentido.');
        expect(s('22.3').text).not.toMatch(/rehusarse/);
        expect(s('24.4').text).not.toMatch(/viuda/);
        expect(wcf.filter((x) => x.note).map((x) => x.sectionReference)).toEqual(['22.3', '24.4', '25.6']);
    });

    it('sin signos dobles, sin «Jesu» suelto, y el capítulo 6 conserva «El pecado» en el título', () => {
        const todo = [...wcf, ...wsc].map((s) => s.text).join(' ');
        expect(todo).not.toMatch(/[.,;:]\s*[.,;:]/);
        expect(todo).not.toMatch(/\bJesu\b/);
        expect(sinGuiones('Jesu Cristo y Jesu--Cristo')).toBe('Jesucristo y Jesucristo');
        expect(titulosPorCapitulo(wcf).find((s) => s.sectionReference === '6.1')!.title).toMatch(/El pecado/);
    });

    it('los JSON generados están al día con la transcripción y las reglas (si no, correr thomson1880.ts)', () => {
        expect(generadoWcf.sections).toEqual(titulosPorCapitulo(confesion(fuente.confesion)));
        expect(generadoWsc.sections).toEqual(catecismo(fuente.catecismo));
        expect(generadoWcf.edition).toBe(EDICION_CONFESION);
        expect(generadoWsc.edition).toBe(EDICION_CATECISMO);
    });

    it('el cargador une el español a cada sección inglesa', () => {
        const seed = loadLocalSeed('westminster-confession-american')!;
        expect(seed.sections.every((s) => s.es?.text)).toBe(true);
        expect(seed.sections.find((s) => s.sectionReference === '1.1')!.es!.title).toBe('Las Sagradas Escrituras');
        expect(loadLocalSeed('westminster-shorter-catechism')!.sections[0]!.es!.question).toMatch(/^¿Cuál es el fin principal del hombre\?$/);
        expect(loadLocalSeed('westminster-confession')!.sections[0]!.es).toBeUndefined();
        expect(spanishEdition('westminster-confession-american')).toMatch(/H\. C\. Thomson/);
        expect(spanishEdition('westminster-shorter-catechism')).not.toMatch(/Thomson/);
    });

    it('libros: un «## » por sección, cita en español y textos de prueba que el índice entiende igual que en inglés', () => {
        for (const { id, confessionId } of LIBROS_EN_ESPANOL) {
            const { ficha, markdown } = libroEnEspanol(id);
            expect(markdown.match(/^## /gm)).toHaveLength(ficha.expectedSections);
            expect(ficha.expectedSections).toBe(loadLocalSeed(confessionId)!.sections.length);
            expect(markdown).not.toMatch(/\bIA\b|\bAI\b/);
        }
        expect(libroEnEspanol('pd-westminster-shorter-catechism-es').markdown).toContain('## CMW P. 1\n');
        const osis = new Set(loadLocalSeed('westminster-confession-american')!.sections.flatMap((s) => s.proofTexts ?? []));
        for (const o of osis) {
            expect(refsDeTexto(textoDePrueba(o, NOMBRE_ESPANOL)), o).toEqual(refsDeTexto(textoDePrueba(o, NOMBRE_INGLES)));
        }
    });
});
