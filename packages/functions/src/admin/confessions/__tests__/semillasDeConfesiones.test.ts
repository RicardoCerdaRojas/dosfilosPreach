import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { CONFESSION_CATALOG } from '../catalog';
import { hasLocalSeed, loadLocalSeed } from '../loader';

/**
 * Confesiones de dominio público (2026-12-05, docs/FASE_CONFESIONES_PD_2026-12.md).
 * Hasta hoy solo los 4 credos antiguos tenían texto: la validación confesional
 * no tenía nada distintivo de ninguna tradición contra qué comparar un sermón.
 */
const ESPERADAS: Record<string, number> = {
    'westminster-confession': 172,
    'westminster-shorter-catechism': 107,
    'westminster-larger-catechism': 196,
    'london-baptist-confession-1689': 160,
    // 118: la fuente anidaba la 105 y la 109 dentro de los textos de prueba de la 104 y la 108.
    'baptist-catechism-1693': 118,
    'savoy-declaration': 159,
    'thirty-nine-articles': 39,
    'belgic-confession': 37,
    'heidelberg-catechism': 129,
    'canons-of-dort': 93,
    'augsburg-confession': 31,
    // Fase 5a: 172 − 1 (el 31.2 de 1647 no está en el texto americano).
    'westminster-confession-american': 171,
    'westminster-larger-catechism-american': 196,
    'scots-confession': 26,
    'abstract-of-principles-1858': 20,
};

describe('semillas de las confesiones', () => {
    it('toda confesión «sectioned» del catálogo tiene su texto; las de referencia no', () => {
        for (const c of CONFESSION_CATALOG) {
            expect(hasLocalSeed(c.id), c.id).toBe(c.sectionType === 'sectioned');
        }
        expect(CONFESSION_CATALOG).toHaveLength(22);
    });

    it('cada una con sus secciones completas, referencias únicas, orden 1..n y texto limpio', () => {
        for (const [id, n] of Object.entries(ESPERADAS)) {
            const seed = loadLocalSeed(id)!;
            expect(seed.confessionId, id).toBe(id);
            expect(seed.sections, id).toHaveLength(n);
            const refs = seed.sections.map((s) => s.sectionReference);
            expect(new Set(refs).size, id).toBe(n);
            // Los ids de Firestore salen de la referencia: tampoco pueden chocar.
            expect(new Set(refs.map((r) => r.replace(/[/]/g, '_').replace(/\s+/g, '-'))).size, id).toBe(n);
            expect(seed.sections.map((s) => s.order)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
            for (const s of seed.sections) {
                expect(s.text.length, `${id} ${s.sectionReference}`).toBeGreaterThan(15);
                expect(s.text, `${id} ${s.sectionReference}`).not.toMatch(/\[(?:[a-z]{1,2}|\d{1,3})\]|\*\*/);
            }
        }
    });

    it('los textos de prueba de la fuente llegan en OSIS (las confesiones que los traen)', () => {
        const osis = /^[1-3]?[A-Z][A-Za-z]+\.\d+(\.\d+)?(-[1-3]?[A-Z][A-Za-z]+\.\d+(\.\d+)?)?$/;
        const minimo: Record<string, number> = { 'scots-confession': 20 };
        for (const id of ['westminster-confession', 'london-baptist-confession-1689', 'westminster-shorter-catechism', 'heidelberg-catechism', 'baptist-catechism-1693', 'westminster-confession-american', 'westminster-larger-catechism-american', 'scots-confession']) {
            const con = loadLocalSeed(id)!.sections.filter((s) => s.proofTexts?.length);
            expect(con.length, id).toBeGreaterThan(minimo[id] ?? 100);
            for (const s of con) for (const v of s.proofTexts!) expect(v, `${id} ${s.sectionReference}`).toMatch(osis);
        }
        expect(loadLocalSeed('westminster-confession')!.sections[0]!.proofTexts).toContain('Rom.1.32');
        const keach = loadLocalSeed('baptist-catechism-1693')!.sections;
        expect(keach.map((s) => s.sectionReference)).toEqual(Array.from({ length: 118 }, (_, i) => `Q${i + 1}`));
        expect(keach.find((s) => s.sectionReference === 'Q105')!.question).toBe('What is the visible church?');
    });

    it('textos clave, en la traducción de dominio público', () => {
        expect(loadLocalSeed('heidelberg-catechism')!.sections[0]!.text).toMatch(/^What is thy only comfort in life and death\?/);
        expect(loadLocalSeed('london-baptist-confession-1689')!.sections[0]!.text).toMatch(/^The Holy Scripture is the only sufficient, certain, and infallible rule/);
        // Westminster de 1647 (la revisión americana es otra semilla): cap. 23.3 conserva el magistrado civil.
        expect(loadLocalSeed('westminster-confession')!.sections.find((s) => s.sectionReference === '23.3')!.text).toMatch(/heresies be suppressed/);
        const aug = loadLocalSeed('augsburg-confession')!.sections;
        expect(aug.map((s) => s.sectionReference)).toEqual([...Array.from({ length: 21 }, (_, i) => String(i + 1)), 'Part I Summary', 'Part II', ...Array.from({ length: 7 }, (_, i) => String(i + 22)), 'Conclusion']);
        expect(aug.at(-1)!.text).not.toMatch(/Duke of Saxony/);
    });

    it('licencia y atribución: el compendium (Apache-2.0) lleva su aviso; Chicago no se carga', () => {
        for (const id of Object.keys(ESPERADAS)) {
            const c = CONFESSION_CATALOG.find((x) => x.id === id)!;
            expect(c.requiredAttribution?.join(' '), id).toMatch(id === 'augsburg-confession' ? /Project Gutenberg/ : /compendium \(Apache-2\.0\)/);
        }
        expect(existsSync(join(__dirname, '../data/LICENSE-compendium-Apache-2.0.txt'))).toBe(true);
        expect(CONFESSION_CATALOG.some((c) => /chicago/i.test(c.id + c.title))).toBe(false);
    });

    describe('texto americano de Westminster (D7)', () => {
        const de1647 = loadLocalSeed('westminster-confession')!.sections;
        const am = loadLocalSeed('westminster-confession-american')!.sections;
        const sec = (secciones: typeof am, ref: string) => secciones.find((s) => s.sectionReference === ref)!;

        it('solo cambian las secciones de la revisión, cada una con su nota', () => {
            const cambiadas = am.filter((s) => {
                const igual = de1647.find((o) => o.sectionReference === s.sectionReference);
                return !igual || igual.text !== s.text || JSON.stringify(igual.proofTexts) !== JSON.stringify(s.proofTexts);
            }).map((s) => s.sectionReference);
            expect(cambiadas).toEqual(['5.5', '7.3', '9.1', '16.6', '20.4', '21.1', '21.5', '22.3', '22.7', '23.3', '24.4', '25.6', '27.2', '31.1', '31.2', '31.3', '31.4']);
            expect(am.filter((s) => s.note).map((s) => s.sectionReference)).toEqual(cambiadas);
            for (const ref of ['20.4', '23.3', '31.1', '31.2']) expect(sec(am, ref).note, ref).toMatch(/1788/);
            // Las variantes de palabra de 1789: cada una dice cuál.
            for (const ref of ['5.5', '7.3', '9.1', '16.6', '21.1', '21.5', '22.7', '27.2']) expect(sec(am, ref).note, ref).toMatch(/^American text \(Philadelphia printing of 1789\): /);
            expect(sec(am, '5.5').note).toMatch(/may be humbled.*upon himself/);
            expect(sec(am, '20.4').note).toMatch(/1788.*"power" reads "powers"/);
            expect(sec(am, '21.5').text).toMatch(/thanksgivings upon special occasions/);
            expect(sec(am, '24.4').note).toMatch(/1887/);
            expect(sec(am, '22.3').note).toMatch(/1903/);
        });

        it('el magistrado civil sin poder sobre la iglesia (1788)', () => {
            expect(sec(am, '20.4').text).not.toMatch(/Civil Magistrate/);
            expect(sec(am, '20.4').text).toMatch(/proceeded against by the censures of the Church\.$/);
            // Los textos de prueba del magistrado (Deut. 13…) se van con la frase.
            expect(sec(am, '20.4').proofTexts).not.toContain('Deut.13.6-Deut.13.12');
            expect(sec(am, '20.4').proofTexts).toContain('Rom.1.32');
            // El texto entero, como la impresión de Filadelfia de 1789.
            expect(sec(am, '23.3').text).toBe("Civil magistrates may not assume to themselves the administration of the Word and Sacraments; or the power of the keys of the kingdom of heaven; or, in the least, interfere in matters of faith. Yet, as nursing fathers, it is the duty of civil magistrates to protect the Church of our common Lord, without giving the preference to any denomination of Christians above the rest, in such a manner that all ecclesiastical persons whatever shall enjoy the full, free, and unquestioned liberty of discharging every part of their sacred functions, without violence or danger. And, as Jesus Christ hath appointed a regular government and discipline in his Church, no law of any commonwealth should interfere with, let, or hinder, the due exercise thereof, among the voluntary members of any denomination of Christians, according to their own profession and belief. It is the duty of civil magistrates to protect the person and good name of all their people, in such an effectual manner as that no person be suffered, either upon pretence of religion or of infidelity, to offer any indignity, violence, abuse, or injury to any other person whatsoever: and to take order, that all religious and ecclesiastical assemblies be held without molestation or disturbance.");
            expect(sec(am, '23.3').text).not.toMatch(/heresies be suppressed|call synods/);
            expect(sec(am, '23.3').proofTexts).toEqual(['2Chr.26.18', 'Matt.16.19', '1Cor.4.1-1Cor.4.2', 'John.18.36', 'Mal.2.7', 'Acts.5.29', 'Isa.49.23', 'Ps.105.15', 'Acts.18.14-Acts.18.16', '2Sam.23.3', '1Tim.2.1', 'Rom.13.4']);
        });

        it('cap. 31: sin el sínodo convocado por el magistrado, y lo que sigue renumerado', () => {
            expect(am.filter((s) => s.sectionReference.startsWith('31.')).map((s) => s.sectionReference)).toEqual(['31.1', '31.2', '31.3', '31.4']);
            expect(sec(am, '31.1').text).toBe("For the better government and further edification of the Church, there ought to be such assemblies as are commonly called synods or councils: and it belongeth to the overseers and other rulers of the particular churches, by virtue of their office, and the power which Christ hath given them for edification, and not for destruction, to appoint such assemblies; and to convene together in them, as often as they shall judge it expedient for the good of the Church.");
            expect(am.some((s) => /As magistrates may lawfully call a synod/.test(s.text))).toBe(false);
            for (const [ref, de] of [['31.2', '31.3'], ['31.3', '31.4'], ['31.4', '31.5']] as const) {
                expect(sec(am, ref).text, ref).toBe(sec(de1647, de).text);
                expect(sec(am, ref).proofTexts, ref).toEqual(sec(de1647, de).proofTexts);
                expect(sec(am, ref).note, ref).toContain(`${de} in the 1647 text`);
            }
        });

        it('22.3, 24.4 y 25.6 sin la última frase de 1647', () => {
            expect(sec(am, '22.3').text).not.toMatch(/sin to refuse an oath/);
            expect(sec(am, '22.3').proofTexts).not.toContain('Neh.5.12');
            expect(sec(am, '24.4').text).not.toMatch(/wife's kindred/);
            expect(sec(am, '24.4').proofTexts).not.toContain('Lev.20.19-Lev.20.21');
            expect(sec(am, '25.6').text).toBe('There is no other Head of the Church but the Lord Jesus Christ. Nor can the Pope of Rome, in any sense, be head thereof.');
            expect(sec(am, '25.6').proofTexts).toEqual(['Eph.1.22', 'Col.1.18', 'Matt.23.8-Matt.23.10']);
        });

        it('Catecismo Mayor: la enmienda de la 109 y las variantes de 1789; los textos de prueba de la 109 quedan todos', () => {
            const w = loadLocalSeed('westminster-larger-catechism')!.sections;
            const a = loadLocalSeed('westminster-larger-catechism-american')!.sections;
            const distintas = a.filter((s, i) => s.text !== w[i]!.text).map((s) => s.sectionReference);
            expect(distintas).toEqual(['Q3', 'Q96', 'Q109', 'Q132', 'Q142', 'Q190']);
            expect(sec(a, 'Q109').note).toMatch(/^American revision of 1788/);
            expect(sec(a, 'Q142').note).toMatch(/^American text \(Philadelphia printing of 1789\)/);
            expect(sec(a, 'Q190').answer).toMatch(/to honor God aright, we pray, that God would/);
            expect(sec(a, 'Q109').answer).not.toMatch(/tolerating/);
            expect(sec(a, 'Q109').answer).toMatch(/not instituted by God himself; the making any representation of God/);
            expect(sec(a, 'Q109').proofTexts).toEqual(sec(w, 'Q109').proofTexts);
            expect(sec(a, 'Q142').answer).toMatch(/unjust enclosures and depredation;/);
            expect(a.filter((s) => s.note).map((s) => s.sectionReference)).toEqual(distintas);
        });
    });

    it('Escocesa y Abstract: textos clave; un punto suelto en la fuente no rompe el OSIS', () => {
        const escocesa = loadLocalSeed('scots-confession')!.sections;
        expect(escocesa[0]!.text).toMatch(/^We confess and acknowledge one only God/);
        expect(escocesa.find((s) => s.sectionReference === '12')!.proofTexts).toContain('John.14-John.16');
        expect(loadLocalSeed('abstract-of-principles-1858')!.sections[0]!.text).toMatch(/^The Scriptures of the Old and New Testaments were given by inspiration of God/);
    });
});
