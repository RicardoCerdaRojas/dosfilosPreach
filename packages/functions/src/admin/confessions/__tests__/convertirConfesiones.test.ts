import { describe, expect, it } from 'vitest';
import { deAugsburgo, deCatecismo, deConfesion, limpiar, textosDePrueba } from '../../../../scripts/confesiones/convertirConfesiones';

describe('convertirConfesiones', () => {
    it('limpiar quita marcas de nota y markdown y normaliza espacios', () => {
        expect(limpiar('inexcusable;[a] yet\n  are they [12] **not** _sufficient_ .')).toBe('inexcusable; yet are they not sufficient.');
        expect(limpiar('all the command- ments, ever- lasting; self-denial')).toBe('all the commandments, everlasting; self-denial');
    });

    it('textosDePrueba aplana lista o mapa por nota, sin repetir', () => {
        expect(textosDePrueba({ a: ['Rom.1.19', 'Rom.1.20'], b: ['Rom.1.20', 'Ps.19.1'] })).toEqual(['Rom.1.19', 'Rom.1.20', 'Ps.19.1']);
        expect(textosDePrueba(['Isa.44.6'])).toEqual(['Isa.44.6']);
        expect(textosDePrueba(['Ps.1.1', null as unknown as string, ''])).toEqual(['Ps.1.1']);
        expect(textosDePrueba(undefined)).toBeUndefined();
    });

    it('confesión: capítulo.párrafo, capítulos de texto corrido, rechazos de Dort y conclusión', () => {
        const s = deConfesion({
            chapters: [
                { name: 'Of God', number: 2, articles: [{ number: 1, text: 'There is but one God.[a]', verses: { a: ['Deut.6.4'] } }] },
                { name: 'Of Faith.', number: 3, text: 'Faith is…' },
                { name: 'First Head', number: 1, articles: [{ number: 1, text: 'As all men have sinned in Adam' }], rejections: [{ number: 1, text: 'Who teach: That the will…' }] },
            ],
            conclusion: '\nAnd this is the declaration.',
        });
        expect(s.map((x) => x.sectionReference)).toEqual(['2.1', '3', '1.1', '1.R1', 'Conclusion']);
        expect(s[0]).toMatchObject({ title: 'Of God', text: 'There is but one God.', proofTexts: ['Deut.6.4'], order: 1 });
        expect(s[3]!.title).toMatch(/Rejection of Errors/);
    });

    it('catecismo: Q y respuesta; Heidelberg con su día del Señor', () => {
        const hc = deCatecismo({ days: [{ number: 1, questions: [{ number: 1, question: 'What is thy only comfort?', answer: 'That I…[a]', verses: { a: ['Rom.14.7'] } }] }] });
        expect(hc[0]).toMatchObject({ sectionReference: 'Q1', title: "Lord's Day 1", question: 'What is thy only comfort?', answer: 'That I…', text: 'What is thy only comfort? That I…', proofTexts: ['Rom.14.7'] });
        expect(deCatecismo({ questions: [{ number: 7, question: 'q', answer: 'a' }] })[0]).not.toHaveProperty('title');
        // Una pregunta anidada por error dentro de los textos de prueba de otra se rescata.
        const k = deCatecismo({ questions: [{ number: 104, question: 'q104', answer: 'a', verses: ['Ps.1.1', null, { number: 105, question: 'q105', answer: 'b', verses: ['Acts.2.42'] }] }] });
        expect(k.map((x) => x.sectionReference)).toEqual(['Q104', 'Q105']);
        expect(k[0]!.proofTexts).toEqual(['Ps.1.1']);
        expect(k[1]!.proofTexts).toEqual(['Acts.2.42']);
    });

    it('Augsburgo: artículos en número, resumen, introducción a los abusos y conclusión, sin firmas', () => {
        const txt = ['Article I: Of God.', '', 'Our Churches teach.', '', 'Article XXI: Of Saints.', 'Memory of saints.', 'This is about the Sum of our Doctrine, here.',
            'ARTICLES IN WHICH ARE REVIEWED THE ABUSES WHICH HAVE BEEN CORRECTED.', 'Inasmuch, then.', 'Article XXVIII: Of Power.', 'Power of bishops.', 'CONCLUSION.', 'These are the chief articles.',
            "Your Imperial Majesty's faithful subjects:", 'John, Duke of Saxony.', '*** END OF THE PROJECT GUTENBERG EBOOK X ***'].join('\n');
        const s = deAugsburgo(txt);
        expect(s.map((x) => x.sectionReference)).toEqual(['1', '21', 'Part I Summary', 'Part II', '28', 'Conclusion']);
        expect(s.find((x) => x.sectionReference === '21')!.text).toBe('Memory of saints.');
        expect(s.at(-1)!.text).toBe('These are the chief articles.');
    });
});
