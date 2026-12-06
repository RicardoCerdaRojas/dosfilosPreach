/**
 * Ortografía actual para el texto español de Westminster (Thomson, Monterey
 * 1880), fase 5b de docs/FASE_CONFESIONES_PD_2026-12.md, decisión D8:
 * «acentos y ortografía actuales, sin tocar palabras ni sintaxis».
 *
 * Tres pasos, cada uno a la vista:
 *   1. `ERRATAS`: errores de imprenta de 1880, corregidos uno por uno y por
 *      sección («honbres» → «hombres»). Son los únicos cambios de palabra.
 *   2. Reglas fijas: «á», «é», «ó», «ú» sueltas pierden el acento; «-ion» lo gana; «El» pronombre pasa a «Él».
 *   3. `FORMAS`: cada palabra de 1880 que cambia, con su forma actual.
 *      «mas» y «aun» dependen del sentido: `MAS_ES_PERO` lista dónde «mas»
 *      es «pero»; en el resto es «más». «aun» es siempre «incluso» aquí.
 *
 * La prueba (`src/admin/confessions/__tests__/thomson1880.test.ts`) exige que, quitados los
 * acentos, el texto actual sea el de 1880 salvo las erratas y las formas de
 * la tabla: así ningún cambio de palabra entra sin estar listado.
 */

export interface Errata {
    /** Sección (`1.1`, `Q49`). */
    ref: string;
    /** Lo impreso, tal cual; tiene que aparecer una sola vez en la sección. */
    de: string;
    a: string;
}

/**
 * Criterio (2026-12-05, a revisión del fundador): se corrigen las letras mal
 * compuestas, incluida la concordancia a la que le falta o sobra una letra
 * («su consejos»); NO se agregan ni se quitan palabras (1.10 queda sin «es»;
 * Q96 conserva «por la "La Cena del Señor"»). Lo dudoso queda como está
 * (8.3 «santificada y ungido»: no se sabe cuál de las dos es la errata).
 * Puntuación: solo el punto que falta antes de una mayúscula (2.2).
 */
export const ERRATAS: readonly Errata[] = [
    { ref: '1.1', de: 'muy necesaria;', a: 'muy necesarias;' },
    { ref: '2.2', de: 'todos su consejos', a: 'todos sus consejos' },
    { ref: '2.2', de: 'mandatos [12] A', a: 'mandatos. [12] A' },
    { ref: '19.7', de: 'la hace dispuesto', a: 'la hace dispuesta' },
    { ref: '4.2', de: 'árbel', a: 'árbol' },
    { ref: '5.6', de: 'inpíos', a: 'impíos' },
    { ref: '5.6', de: 'anteriorios', a: 'anteriores' },
    { ref: '5.6', de: 'cuncupiscencias', a: 'concupiscencias' },
    { ref: '1.10', de: 'descanzar', a: 'descansar' },
    { ref: '7.5', de: 'admistraba', a: 'administraba' },
    { ref: '8.4', de: 'voluntud', a: 'voluntad' },
    { ref: '9.4', de: 'lo bue es', a: 'lo que es' },
    { ref: '10.4', de: 'exprimenten', a: 'experimenten' },
    { ref: '10.4', de: 'deligentes', a: 'diligentes' },
    { ref: '6.6', de: 'puestó', a: 'puesto' },
    { ref: '8.7', de: 'por medió', a: 'por medio' },
    { ref: '11.3', de: 'completatamente', a: 'completamente' },
    { ref: '14.2', de: 'descanzando', a: 'descansando' },
    { ref: '16.7', de: 'comforme', a: 'conforme' },
    { ref: '17.3', de: 'dibilitarán', a: 'debilitarán' },
    { ref: '18.2', de: 'Espíritn', a: 'Espíritu' },
    { ref: '18.3', de: 'rerevelacion', a: 'revelacion' },
    { ref: '18.3', de: 'honbres', a: 'hombres' },
    { ref: '22.1', de: 'habido', a: 'habiendo' },
    { ref: '23.3', de: 'sopretexto', a: 'so pretexto' },
    { ref: '23.3', de: 'molestra', a: 'molestia' },
    { ref: '27.1', de: 'Las sacramentos', a: 'Los sacramentos' },
    { ref: '29.4', de: 'tódas', a: 'todas' },
    { ref: '29.6', de: 'Crito', a: 'Cristo' },
    { ref: 'Q24', de: 'volontad', a: 'voluntad' },
    { ref: 'Q49', de: 'me man', a: 'me aman' },
    { ref: 'Q56', de: 'nuestrò', a: 'nuestro' },
    { ref: 'Q61', de: 'nuestres', a: 'nuestros' },
    { ref: 'Q97', de: 'indiginamente', a: 'indignamente' },
    { ref: 'Q97', de: 'condenacon', a: 'condenacion' },
    { ref: 'Q101', de: 'gloriticarle', a: 'glorificarle' },
    { ref: 'Q107', de: 'quo', a: 'que' },
];

/** Palabra de 1880 (en minúscula) → forma actual. Lo que no está aquí no cambia. */
export const FORMAS: Readonly<Record<string, string>> = {
    // Acentos que ya no se escriben.
    fé: 'fe', fué: 'fue', fuése: 'fuese', dió: 'dio', dá: 'da', tí: 'ti', sér: 'ser',
    ántes: 'antes', ménos: 'menos', entónces: 'entonces', miéntras: 'mientras', léjos: 'lejos',
    hácia: 'hacia', imágen: 'imagen', vírgen: 'virgen', órden: 'orden', exámen: 'examen',
    resúmen: 'resumen', cánon: 'canon', mútua: 'mutua', mútuo: 'mutuo', sábio: 'sabio',
    inícuo: 'inicuo', judáico: 'judaico', judáicas: 'judaicas', moráse: 'morase',
    contínua: 'continua', contínuo: 'continuo', timotéo: 'Timoteo',
    lúcas: 'Lucas', júdas: 'Judas', apocalípsis: 'Apocalipsis',
    // Acentos que faltan.
    tambien: 'también', segun: 'según', despues: 'después', jesus: 'Jesús', ningun: 'ningún',
    algun: 'algún', dia: 'día', dias: 'días', razon: 'razón', perdon: 'perdón', varon: 'varón',
    galardon: 'galardón', aguijon: 'aguijón', corazon: 'corazón', comun: 'común', interes: 'interés',
    ademas: 'además', demas: 'demás', jamas: 'jamás', estan: 'están', adan: 'Adán', filemon: 'Filemón',
    caida: 'caída', caido: 'caído', caidos: 'caídos', creido: 'creído', leida: 'leída', oidos: 'oídos',
    oir: 'oír', guia: 'guía', herejias: 'herejías', todavia: 'todavía', sabiduria: 'sabiduría',
    tenia: 'tenía', habia: 'había', podian: 'podían', poseian: 'poseían', podria: 'podría',
    seria: 'sería', preveia: 'preveía', quebrantaria: 'quebrantaría', sucederia: 'sucedería',
    unico: 'único', comunmente: 'comúnmente', interin: 'ínterin', amen: 'amén', prohibe: 'prohíbe',
    albedrio: 'albedrío', legitimos: 'legítimos', eclesiasticas: 'eclesiásticas', nahum: 'Nahúm',
    // Ortografía de la letra.
    magestad: 'majestad', muger: 'mujer', agenos: 'ajenos', extrangero: 'extranjero', dirije: 'dirige',
    exije: 'exige', zelo: 'celo', zeloso: 'celoso', mescladas: 'mezcladas', parentezco: 'parentesco',
    preciencia: 'presciencia', resureccion: 'resurrección', abedrío: 'albedrío', persuacion: 'persuasión',
    sobretodo: 'sobre todo',
    // Nombres de libros (1.2): solo la ortografía (no «Hageo», que es otro nombre).
    aggéo: 'Ageo', michéas: 'Miqueas', malachías: 'Malaquías', esther: 'Ester', ruth: 'Rut', exodo: 'Éxodo',
};

/**
 * Acentos que dependen del sentido en un lugar preciso (interrogativo o
 * relativo). Solo acento: la prueba exige que, sin tildes, «de» y «a» sean iguales.
 */
export const ACENTOS_POR_SECCION: readonly Errata[] = [
    { ref: '33.3', de: 'a que hora', a: 'a qué hora' },
    { ref: 'Q2', de: 'enseñarnos como hemos', a: 'enseñarnos cómo hemos' },
    { ref: '19.6', de: 'y cuales son', a: 'y cuáles son' },
    { ref: '8.1', de: 'A quién desde', a: 'A quien desde' },
];

/** Dónde «mas» es «pero» (ref y número de aparición en la sección, desde 1). En el resto, «más». */
export const MAS_ES_PERO: ReadonlySet<string> = new Set([
    '8.2#1', '15.5#1', '16.5#1', '22.4#1', 'Q22#1', 'Q33#1', 'Q57#1', 'Q59#1', 'Q82#1', 'Q95#1', 'Q106#1',
]);

const LETRA = 'A-Za-zÁÉÍÓÚÜÑáéíóúüñ';
const PALABRA = new RegExp(`[${LETRA}]+`, 'g');

function conMayuscula(original: string, nueva: string): string {
    if (original[0] === original[0]!.toUpperCase() && original[0] !== original[0]!.toLowerCase()) {
        return nueva[0]!.toUpperCase() + nueva.slice(1);
    }
    return nueva;
}

/** Busca `de` como palabras enteras (no dentro de otra): «quo» no toca «quorum». */
function reemplazarEnSeccion(lista: readonly Errata[], que: string, ref: string, texto: string, todas = false): string {
    let t = texto;
    for (const e of lista.filter((x) => x.ref === ref)) {
        const rx = new RegExp(`(?<![\\p{L}])${e.de.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'gu');
        const veces = t.match(rx)?.length ?? 0;
        if (todas ? veces < 1 : veces !== 1) throw new Error(`${que} ${ref} «${e.de}»: aparece ${veces} veces`);
        t = t.replace(rx, () => e.a);
    }
    return t;
}

export const aplicarErratas = (ref: string, texto: string) => reemplazarEnSeccion(ERRATAS, 'Errata', ref, texto);

/** «El» pronombre → «Él». Artículo si lo sigue una mayúscula o abre frase (salvo «El es»). */
function pronombreEl(t: string): string {
    return t.replace(/(?<![\p{L}])El(?![\p{L}])(?=(\s*)(\S*))/gu, (m, _esp: string, sig: string, pos: number) => {
        const antes = t.slice(0, pos).trimEnd();
        const abreFrase = antes === '' || /[.?!:"“]$|\|\|$/.test(antes);
        if (/^[A-ZÁÉÍÓÚÑ"“]/.test(sig)) return m;
        if (abreFrase) return /^es\b/.test(sig) ? 'Él' : m;
        return 'Él';
    });
}

/**
 * El texto de una sección (ya sin erratas) en ortografía actual. Un título
 * (`titulo: true`) no pasa por «Él» («El pecado») ni por los acentos por
 * sección, que se buscan en el cuerpo.
 */
export function ortografiaActual(ref: string, texto: string, { titulo = false } = {}): string {
    let mas = 0;
    let t = texto.replace(PALABRA, (w) => {
        const min = w.toLowerCase();
        if (min === 'á' || min === 'é' || min === 'ó' || min === 'ú') return { á: 'a', é: 'e', ó: 'o', ú: 'u' }[min]!.replace(/^./, (c) => (w === min ? c : c.toUpperCase()));
        if (min === 'mas') {
            mas += 1;
            return MAS_ES_PERO.has(`${ref}#${mas}`) ? w : conMayuscula(w, 'más');
        }
        if (Object.hasOwn(FORMAS, min)) return conMayuscula(w, FORMAS[min]!);
        // «-ion» es aguda («religión»); «guion» y «Sion» son monosílabos y no llevan tilde.
        if (min.length > 4 && min.endsWith('ion') && min !== 'guion') return w.slice(0, -3) + (w.endsWith('ION') ? 'IÓN' : 'ión');
        return w;
    });
    if (titulo) return t;
    return reemplazarEnSeccion(ACENTOS_POR_SECCION, 'Acento', ref, pronombreEl(t), true);
}
