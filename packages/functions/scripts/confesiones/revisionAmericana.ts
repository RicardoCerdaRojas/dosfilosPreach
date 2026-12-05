/**
 * El texto americano de Westminster (fase 5a de docs/FASE_CONFESIONES_PD_2026-12.md,
 * D7 aprobada 2026-12-05): lo que confiesan hoy la OPC y la PCA.
 *
 * Se arma desde la transcripción de 1647 del compendium con cada cambio
 * escrito aquí. Tres clases:
 *   1. Las enmiendas americanas de 1788 (20.4, 23.3, cap. 31; Catecismo Mayor
 *      109): texto de la impresión de Filadelfia de 1789, la primera americana
 *      (archive.org `const00pres`), y los textos de prueba nuevos de Schaff,
 *      The Creeds of Christendom, vol. 3, 1877 (archive.org `creedschristendo03scha`).
 *   2. Las variantes de palabra de la impresión de 1789 que la OPC conserva
 *      hoy (5.5 «upon», 21.5 «special»…). Criterio: se aplica solo donde 1789
 *      y el texto actual de la OPC leen igual contra 1647; la pura ortografía
 *      (-eth/-s, «fulness», «a/an») queda como en la transcripción. Las
 *      variantes de 1789 que la OPC no sigue (1.9 «may», 25.2…) no entran.
 *   3. Lo que quitaron después (1887: 24.4; 1903: 22.3; 25.6 sin «Anticristo»):
 *      solo se borran palabras de 1647, cotejado con el texto actual de la OPC.
 * El texto de la OPC tiene derechos: se usó para cotejar, nada se copió de él.
 *
 * Cada cambio exige encontrar el texto de 1647 tal cual: si la fuente cambia,
 * la conversión falla en vez de producir un texto mezclado. Los textos de
 * prueba cuya marca ([c]) desaparece con lo borrado se van con ella.
 */

type Versos = Record<string, string[]>;

export interface CambioDeArticulo {
    capitulo: number;
    articulo: number;
    /** Texto de 1647 con sus marcas de nota, que tiene que estar tal cual. */
    de: string;
    /** El texto americano, con marcas de nota para los textos de prueba. */
    a: string;
    /** Textos de prueba nuevos o reemplazados, por marca. */
    versos?: Versos;
    nota: string;
}

export interface CambioDePregunta {
    pregunta: number;
    de: string;
    a: string;
    nota: string;
}

const NOTA_1788 = 'American revision of 1788';
const NOTA_1789 = 'American text (Philadelphia printing of 1789)';

/** Una variante de palabra de 1789 que la OPC conserva (clase 2). */
const variante = (capitulo: number, articulo: number, de: string, a: string, nota: string): CambioDeArticulo =>
    ({ capitulo, articulo, de, a, nota: `${NOTA_1789}: ${nota}.` });

export const CAMBIOS_CONFESION: readonly CambioDeArticulo[] = [
    {
        capitulo: 20,
        articulo: 4,
        de: 'proceeded against by the censures of the Church, and by the power of the Civil Magistrate.[c]',
        a: 'proceeded against by the censures of the Church.',
        nota: `${NOTA_1788}: omits "and by the power of the Civil Magistrate" and the proof texts for it.`,
    },
    {
        capitulo: 22,
        articulo: 3,
        de: ' Yet it is a sin to refuse an oath touching anything that is good and just, being imposed by lawful authority.[c]',
        a: '',
        nota: 'American revision of 1903: the last sentence of the 1647 text ("Yet it is a sin to refuse an oath…") is omitted.',
    },
    {
        capitulo: 23,
        articulo: 3,
        de: 'The civil magistrate may not assume to himself the administration of the Word and Sacraments, or the power of the keys of the kingdom of heaven:[a] yet he hath authority, and it is his duty to take order, that unity and peace be preserved in the Church, that the truth of God be kept pure and entire, that all blasphemies and heresies be suppressed, all corruptions and abuses in worship and discipline prevented or reformed, and all the ordinances of God duly settled, administered, and observed.[b] For the better effecting whereof he hath power to call synods, to be present at them, and to provide that whatsoever is transacted in them be according to the mind of God.[c]',
        a: 'Civil magistrates may not assume to themselves the administration of the Word and Sacraments;[a] or the power of the keys of the kingdom of heaven;[b] or, in the least, interfere in matters of faith.[c] Yet, as nursing fathers, it is the duty of civil magistrates to protect the Church of our common Lord, without giving the preference to any denomination of Christians above the rest, in such a manner that all ecclesiastical persons whatever shall enjoy the full, free, and unquestioned liberty of discharging every part of their sacred functions, without violence or danger.[d] And, as Jesus Christ hath appointed a regular government and discipline in his Church, no law of any commonwealth should interfere with, let, or hinder, the due exercise thereof, among the voluntary members of any denomination of Christians, according to their own profession and belief.[e] It is the duty of civil magistrates to protect the person and good name of all their people, in such an effectual manner as that no person be suffered, either upon pretence of religion or of infidelity, to offer any indignity, violence, abuse, or injury to any other person whatsoever: and to take order, that all religious and ecclesiastical assemblies be held without molestation or disturbance.[f]',
        versos: {
            a: ['2Chr.26.18'],
            b: ['Matt.16.19', '1Cor.4.1-1Cor.4.2'],
            c: ['John.18.36', 'Mal.2.7', 'Acts.5.29'],
            d: ['Isa.49.23'],
            e: ['Ps.105.15', 'Acts.18.14-Acts.18.16'],
            f: ['2Sam.23.3', '1Tim.2.1', 'Rom.13.4'],
        },
        nota: `${NOTA_1788}: the section is rewritten for the separation of church and state (text as in the Philadelphia printing of 1789; proof texts as in Schaff, Creeds of Christendom, vol. 3, pp. 653-654).`,
    },
    {
        capitulo: 24,
        articulo: 4,
        de: " The man may not marry any of his wife's kindred nearer in blood than he may of his own, nor the woman of her husband's kindred nearer in blood than of her own.[c]",
        a: '',
        nota: 'American revision of 1887: the last sentence of the 1647 text ("The man may not marry any of his wife\'s kindred…") is omitted.',
    },
    {
        capitulo: 25,
        articulo: 6,
        de: 'There is no other Head of the Church but the Lord Jesus Christ:[a] nor can the Pope of Rome, in any sense be head thereof; but is that Antichrist, that man of sin and son of perdition, that exalteth himself in the Church against Christ, and all that is called God.[b]',
        a: 'There is no other Head of the Church but the Lord Jesus Christ.[a] Nor can the Pope of Rome, in any sense, be head thereof.[b]',
        versos: { b: ['Matt.23.8-Matt.23.10'] },
        nota: 'As confessed by the OPC and the PCA: the 1647 text without the clause naming the Pope "that Antichrist, that man of sin and son of perdition", and without the proof texts for that clause.',
    },
    {
        capitulo: 31,
        articulo: 1,
        de: 'there ought to be such assemblies as are commonly called synods or councils.[a]',
        a: 'there ought to be such assemblies as are commonly called synods or councils:[a] and it belongeth to the overseers and other rulers of the particular churches, by virtue of their office, and the power which Christ hath given them for edification, and not for destruction, to appoint such assemblies;[b] and to convene together in them, as often as they shall judge it expedient for the good of the Church.[c]',
        versos: { b: ['Acts.15'], c: ['Acts.15.22-Acts.15.23', 'Acts.15.25'] },
        nota: `${NOTA_1788}: adds the clause on the overseers and rulers of the churches appointing assemblies (text as in the Philadelphia printing of 1789; proof texts as in Schaff, Creeds of Christendom, vol. 3, p. 669).`,
    },
    // Clase 2: variantes de palabra de 1789 que la OPC conserva.
    variante(5, 5, 'that they be humbled', 'that they may be humbled', '"that they be humbled" reads "that they may be humbled"'),
    variante(5, 5, 'their support unto himself', 'their support upon himself', '"unto himself" reads "upon himself"'),
    variante(7, 3, 'he freely offered unto sinners', 'he freely offereth unto sinners', '"offered" reads "offereth"'),
    variante(9, 1, 'natural liberty, that is neither', 'natural liberty, that it is neither', '"that is" reads "that it is"'),
    variante(16, 6, 'Yet notwithstanding, the persons', 'Notwithstanding, the persons', 'omits "Yet"'),
    variante(20, 4, 'And because the power which God', 'And because the powers which God', '"power" reads "powers"'),
    variante(21, 1, 'so limited to his own', 'so limited by his own', '"limited to" reads "limited by"'),
    variante(21, 1, 'any visible representations or', 'any visible representation or', '"representations" reads "representation"'),
    variante(21, 5, 'thanksgivings upon several occasions', 'thanksgivings upon special occasions', '"several occasions" reads "special occasions"'),
    variante(22, 7, 'In which respect, Popish', 'In which respects, Popish', '"respect" reads "respects"'),
    variante(27, 2, 'the names and the effects of the one', 'the names and effects of the one', 'omits "the" before "effects"'),
];

/** 1647 31.2 (el magistrado puede convocar un sínodo) no está en el texto americano. */
export const ARTICULO_SUPRIMIDO = { capitulo: 31, articulo: 2, empieza: 'As magistrates may lawfully call a synod' } as const;

export const CAMBIOS_CATECISMO_MAYOR: readonly CambioDePregunta[] = [
    {
        pregunta: 109,
        de: ' tolerating a false religion;[6]',
        a: '',
        nota: `${NOTA_1788}: omits "tolerating a false religion".`,
    },
    // Variantes de palabra de 1789 que la OPC conserva (clase 2).
    { pregunta: 3, de: 'Old and New Testaments are', a: 'Old and New Testament are', nota: `${NOTA_1789}: "Testaments" reads "Testament".` },
    { pregunta: 96, de: 'flee from wrath to come', a: 'flee from the wrath to come', nota: `${NOTA_1789}: "from wrath" reads "from the wrath".` },
    { pregunta: 132, de: 'the advancement of prosperity', a: 'the advancement or prosperity', nota: `${NOTA_1789}: "advancement of prosperity" reads "advancement or prosperity".` },
    { pregunta: 142, de: 'unjust enclosures and depopulations;', a: 'unjust enclosures and depredation;', nota: `${NOTA_1789}: "depopulations" reads "depredation".` },
    { pregunta: 190, de: 'God aright,[2] pray, that', a: 'God aright,[2] we pray, that', nota: `${NOTA_1789}: "pray" reads "we pray".` },
];

const marcas = (texto: string) => new Set([...texto.matchAll(/\[([a-z]{1,2}|\d{1,3})\]/g)].map((m) => m[1]!));

function reemplazarUnaVez(texto: string, de: string, a: string, donde: string): string {
    const i = texto.indexOf(de);
    if (i < 0 || texto.indexOf(de, i + 1) >= 0) throw new Error(`${donde}: el texto de 1647 no está una sola vez: «${de.slice(0, 60)}…»`);
    return texto.slice(0, i) + a + texto.slice(i + de.length);
}

/** Sin los textos de prueba cuya marca ya no está en el texto. */
function versosVigentes(texto: string, versos: unknown): unknown {
    if (!versos || Array.isArray(versos) || typeof versos !== 'object') return versos;
    const quedan = marcas(texto);
    return Object.fromEntries(Object.entries(versos as Versos).filter(([k]) => quedan.has(k)));
}

type Doc = Record<string, any>;

/** La Confesión con los cambios americanos. No toca el documento de entrada. */
export function confesionAmericana(original: Doc): Doc {
    const doc: Doc = structuredClone(original);
    const capitulo = (n: number) => {
        const ch = doc.chapters.find((c: Doc) => c.number === n);
        if (!ch) throw new Error(`Falta el capítulo ${n}`);
        return ch;
    };
    for (const c of CAMBIOS_CONFESION) {
        const art = capitulo(c.capitulo).articles.find((a: Doc) => a.number === c.articulo);
        if (!art) throw new Error(`Falta ${c.capitulo}.${c.articulo}`);
        const texto = reemplazarUnaVez(String(art.text), c.de, c.a, `${c.capitulo}.${c.articulo}`);
        art.text = texto;
        art.verses = versosVigentes(texto, { ...(art.verses ?? {}), ...(c.versos ?? {}) });
        art.note = art.note ? `${art.note} ${c.nota}` : c.nota;
    }
    const ch = capitulo(ARTICULO_SUPRIMIDO.capitulo);
    const suprimido = ch.articles.find((a: Doc) => a.number === ARTICULO_SUPRIMIDO.articulo);
    if (!suprimido || !String(suprimido.text).startsWith(ARTICULO_SUPRIMIDO.empieza)) {
        throw new Error(`${ARTICULO_SUPRIMIDO.capitulo}.${ARTICULO_SUPRIMIDO.articulo} no es el que se suprime`);
    }
    ch.articles = ch.articles
        .filter((a: Doc) => a !== suprimido)
        .map((a: Doc) => {
            if (a.number < ARTICULO_SUPRIMIDO.articulo) return a;
            const de1647 = `${ARTICULO_SUPRIMIDO.capitulo}.${a.number}`;
            return {
                ...a,
                number: a.number - 1,
                note: `${NOTA_1788}: the 1647 section 31.2 (magistrates may call synods) is omitted, so this section is ${de1647} in the 1647 text.`,
            };
        });
    return doc;
}

/** El Catecismo Mayor con los cambios americanos. No toca el documento de entrada. */
export function catecismoMayorAmericano(original: Doc): Doc {
    const doc: Doc = structuredClone(original);
    for (const c of CAMBIOS_CATECISMO_MAYOR) {
        const q = doc.questions.find((x: Doc) => x.number === c.pregunta);
        if (!q) throw new Error(`Falta la pregunta ${c.pregunta}`);
        q.answer = reemplazarUnaVez(String(q.answer), c.de, c.a, `Q${c.pregunta}`);
        // Los textos de prueba quedan todos: en la transcripción de la 109 ya
        // falta el grupo de «tolerating a false religion» y las claves van
        // corridas en uno desde la [6] (la «6» es la de las imágenes). Filtrar
        // por marca borraría esa y dejaría la de 1647 que el texto americano no tiene.
        q.note = q.note ? `${q.note} ${c.nota}` : c.nota;
    }
    return doc;
}
