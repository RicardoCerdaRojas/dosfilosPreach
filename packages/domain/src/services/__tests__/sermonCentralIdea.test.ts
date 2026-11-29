import { describe, it, expect } from 'vitest';
import { SERMON_CENTRAL_IDEA_MAX_CHARS, sermonCentralIdea, sermonPropositionFromContent } from '../sermonCentralIdea';

/** La forma del sermón 4665421b… (Juan 14:13-14), leída de producción el 2026-11-29. */
const TALLER = [
    '**14** Si algo pidiereis en mi nombre, yo lo haré.',
    '',
    '#### Proposición homilética',
    '',
    'En Juan 14:13-14 veremos tres verdades en las que debemos confiar para orar con esperanza cuando el corazón se turba.',
    '',
    '**Puntos del sermón**',
].join('\n');

describe('sermonPropositionFromContent', () => {
    it('el título «Proposición homilética» y su párrafo (forma del Taller)', () => {
        expect(sermonPropositionFromContent(TALLER)).toBe(
            'En Juan 14:13-14 veremos tres verdades en las que debemos confiar para orar con esperanza cuando el corazón se turba.',
        );
    });

    it('el rótulo en la misma línea, en negrita y con dos puntos', () => {
        expect(sermonPropositionFromContent('Intro.\n\n**Proposición homilética:** En Esdras 4:1-5 veremos dos formas de oposición.'))
            .toBe('En Esdras 4:1-5 veremos dos formas de oposición.');
        expect(sermonPropositionFromContent('Proposición — Dios guarda a los suyos.')).toBe('Dios guarda a los suyos.');
    });

    it('el rótulo como renglón propio, con la proposición abajo o en el párrafo siguiente', () => {
        expect(sermonPropositionFromContent('**Proposición**\nDios guarda a los suyos.')).toBe('Dios guarda a los suyos.');
        expect(sermonPropositionFromContent('**Proposición homilética**\n\nDios guarda a los suyos.')).toBe('Dios guarda a los suyos.');
    });

    it('sin tilde, en inglés y como cita en bloque', () => {
        expect(sermonPropositionFromContent('## Proposicion homiletica\n\nUna idea.')).toBe('Una idea.');
        expect(sermonPropositionFromContent('## Homiletical Proposition\n\nOne idea.')).toBe('One idea.');
        expect(sermonPropositionFromContent('### Proposición\n\n> Una idea\n> en dos renglones.')).toBe('Una idea en dos renglones.');
    });

    it('las formas que encontró la revisión adversarial: lista, título con texto, título numerado, punto, cita', () => {
        expect(sermonPropositionFromContent('- **Proposición:** Dios guarda.')).toBe('Dios guarda.');
        expect(sermonPropositionFromContent('### Proposición: Dios guarda.')).toBe('Dios guarda.');
        expect(sermonPropositionFromContent('## III. Proposición homilética\n\nDios guarda.')).toBe('Dios guarda.');
        expect(sermonPropositionFromContent('**Proposición homilética.** Dios guarda.')).toBe('Dios guarda.');
        expect(sermonPropositionFromContent('> **Proposición:** Dios guarda.')).toBe('Dios guarda.');
        expect(sermonPropositionFromContent('1. Intro\n2. **Proposición:** Dios guarda.')).toBe('Dios guarda.');
    });

    it('un punto pegado no es separador, y la lista o el título sin texto no inventan', () => {
        expect(sermonPropositionFromContent('**Proposición.**Dios')).toBeNull();
        expect(sermonPropositionFromContent('- Proposiciones de valor: X')).toBeNull();
        expect(sermonPropositionFromContent('## Proposición exegética: X')).toBeNull();
        expect(sermonPropositionFromContent('## 2. Proposición')).toBeNull();
    });

    it('NO toma la proposición exegética ni palabras que solo empiezan igual', () => {
        expect(sermonPropositionFromContent('## Proposición exegética\n\nEl autor dice X.')).toBeNull();
        expect(sermonPropositionFromContent('Proposición exegética: el autor dice X.')).toBeNull();
        expect(sermonPropositionFromContent('## Proposiciones\n\nVarias.')).toBeNull();
        expect(sermonPropositionFromContent('Proposition-based preaching is common.')).toBeNull();
    });

    it('un título sin párrafo detrás no corta la búsqueda: sigue a la siguiente', () => {
        expect(sermonPropositionFromContent('## Proposición\n\n## Otra\n\n**Proposición:** La segunda.')).toBe('La segunda.');
        expect(sermonPropositionFromContent('**Proposición**\n\n## Otra\n\n**Proposición:** La segunda.')).toBe('La segunda.');
    });

    it('sin proposición o sin contenido → null', () => {
        expect(sermonPropositionFromContent('Solo un párrafo.')).toBeNull();
        expect(sermonPropositionFromContent(undefined)).toBeNull();
    });
});

describe('sermonCentralIdea', () => {
    const base = { title: 'Esdras 4:1-5 — La oposición', content: TALLER };

    it('la tesis guardada del pastor va primero', () => {
        expect(sermonCentralIdea({ ...base, wizardProgress: { draft: { pastoralSeed: { centralIdea: '  Mi tesis.  ' } } } })).toBe('Mi tesis.');
    });

    it('sin tesis guardada, la proposición del manuscrito, no el título (fundador, 2026-11-29)', () => {
        expect(sermonCentralIdea(base)).toMatch(/^En Juan 14:13-14 veremos tres verdades/);
        // También antes que el título del borrador: un título no es una idea.
        expect(sermonCentralIdea({ ...base, wizardProgress: { draft: { title: 'Borrador' } } })).toMatch(/^En Juan 14:13-14/);
    });

    it('sin proposición: el título del borrador y después el título', () => {
        expect(sermonCentralIdea({ title: 'T', content: 'x', wizardProgress: { draft: { title: ' Borrador ' } } })).toBe('Borrador');
        expect(sermonCentralIdea({ title: ' Título ', content: 'x' })).toBe('Título');
    });

    it('una tesis vacía no tapa la proposición', () => {
        expect(sermonCentralIdea({ ...base, wizardProgress: { draft: { pastoralSeed: { centralIdea: '   ' } } } })).toMatch(/^En Juan/);
    });

    it('se recorta al tope con «…»', () => {
        const larga = 'a'.repeat(SERMON_CENTRAL_IDEA_MAX_CHARS + 50);
        const idea = sermonCentralIdea({ title: 'T', content: `**Proposición:** ${larga}` });
        expect(idea).toHaveLength(SERMON_CENTRAL_IDEA_MAX_CHARS + 1);
        expect(idea.endsWith('…')).toBe(true);
        expect(sermonCentralIdea({ title: 'T', content: `**Proposición:** ${'a'.repeat(SERMON_CENTRAL_IDEA_MAX_CHARS)}` }))
            .toHaveLength(SERMON_CENTRAL_IDEA_MAX_CHARS);
    });
});
