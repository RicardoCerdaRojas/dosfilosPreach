import { describe, expect, it } from 'vitest';
import { buildOutline, outlineSectionKind, OUTLINE_CITATION_MAX, OUTLINE_CUE_MAX } from '../preachOutline';

/** Un movimiento sintético, con la forma de un sermón expositivo real. */
const PUNTO = [
    '### Lectura: Jonás 4:5, 6',
    '',
    '**5** Y salió Jonás de la ciudad, y acampó hacia el oriente.',
    '',
    '**6** Y preparó Jehová Dios una planta.',
    '',
    '### Exposición',
    '',
    '***Dios cuida al profeta que no quiere cuidar a nadie.***',
    '',
    '**Jonás espera el castigo.** Se fue al oriente y dice el texto que ***"se sentó debajo de ella a la sombra"***, mirando la ciudad.',
    '',
    'Este párrafo es sólo prosa, sin negrita, y no va al bosquejo.',
    '',
    '**Dios prepara una planta.** La planta es pura **gracia** para un profeta enojado.',
    '',
    '> **La sombra que Dios da no es para esperar la ruina de otros.**',
    '',
    '### Palabras clave',
    '',
    '- **"preparó"** — מָנָה (*maná*) — designar, asignar.',
    '',
    '### Cita de autoridad',
    '',
    '> "Dios quiso enseñar a Jonás con una planta." — Juan Calvino, *Comentario a Jonás*, sobre 4:10 (traducción propia).',
    '',
    '### Referencias cruzadas',
    '',
    '- La paciencia de Dios con el que se enoja (Salmo 103:8).',
    '- El amor es sufrido (1 Corintios 13:4).',
    '',
    '### Ilustración: La planta del balcón',
    '',
    'Una vecina regaba una planta que no era suya.',
    '',
    '### Implicaciones',
    '',
    '1. **Implicación:** Dios te cuida aunque estés enojado. Y lo hace con paciencia.',
    '2. Tu sombra es para compartirla.',
    '',
    '### Transición',
    '',
    'Pero la planta se secó.',
].join('\n');

describe('bosquejo de un movimiento expositivo', () => {
    const outline = buildOutline(PUNTO);
    const texts = outline.map((i) => ('text' in i ? i.text : ''));

    it('la lectura es UNA línea con la cita; los números de versículo no quedan sueltos', () => {
        expect(outline[0]).toEqual({ kind: 'reading', label: 'Lectura', text: 'Jonás 4:5, 6' });
        expect(texts).not.toContain('5');
        expect(texts).not.toContain('6');
        expect(texts.join(' ')).not.toContain('acampó');
    });

    it('el párrafo en negrita y cursiva es la idea del punto', () => {
        expect(outline).toContainEqual({ kind: 'thesis', text: 'Dios cuida al profeta que no quiere cuidar a nadie.' });
    });

    it('los párrafos que empiezan en negrita son subpuntos numerados, con su cita breve debajo', () => {
        const i1 = outline.findIndex((i) => i.kind === 'idea' && i.ordinal === '1');
        expect(outline[i1]).toEqual({ kind: 'idea', text: 'Jonás espera el castigo.', ordinal: '1' });
        expect(outline[i1 + 1]).toEqual({ kind: 'citation', text: '"se sentó debajo de ella a la sombra"' });
        expect(outline).toContainEqual({ kind: 'idea', text: 'Dios prepara una planta.', ordinal: '2' });
    });

    it('la prosa y el énfasis de una palabra no van', () => {
        expect(texts).not.toContain('gracia');
        expect(texts.join(' ')).not.toContain('sólo prosa');
    });

    it('la frase para recordar', () => {
        expect(outline).toContainEqual({ kind: 'keyline', text: 'La sombra que Dios da no es para esperar la ruina de otros.' });
    });

    it('las secciones de apoyo: una línea; la autoridad y las referencias, con lo que se lee', () => {
        expect(outline.filter((i) => i.kind === 'support' || (i.kind === 'point' && i.label))).toEqual([
            { kind: 'support', label: 'Palabras clave', text: '"preparó" · מָנָה (maná)' },
            { kind: 'support', label: 'Cita de autoridad', text: 'Juan Calvino' },
            { kind: 'point', label: 'Salmo 103:8', text: 'La paciencia de Dios con el que se enoja' },
            { kind: 'point', label: '1 Corintios 13:4', text: 'El amor es sufrido' },
            { kind: 'support', label: 'Ilustración', text: 'La planta del balcón' },
        ]);
    });

    it('REGRESIÓN (iPad, 2026-12-07): la cita de autoridad se ve entera, no sólo el autor', () => {
        const at = outline.findIndex((i) => i.kind === 'support' && i.label === 'Cita de autoridad');
        expect(outline[at + 1]).toEqual({ kind: 'verbatim', text: 'Dios quiso enseñar a Jonás con una planta.' });
    });

    it('REGRESIÓN (iPad, 2026-12-07): las referencias llevan su versículo, bajo su rótulo', () => {
        const at = outline.findIndex((i) => i.kind === 'heading' && i.text === 'Referencias cruzadas');
        expect(outline[at + 1]).toEqual({ kind: 'point', label: 'Salmo 103:8', text: 'La paciencia de Dios con el que se enoja' });
    });

    it('implicaciones: su primera oración, sin el rótulo repetido; la transición no va', () => {
        expect(outline.slice(-3)).toEqual([
            { kind: 'heading', text: 'Implicaciones' },
            { kind: 'point', text: 'Dios te cuida aunque estés enojado.' },
            { kind: 'point', text: 'Tu sombra es para compartirla.' },
        ]);
        expect(texts.join(' ')).not.toContain('se secó');
    });

    it('el orden completo', () => {
        expect(outline.map((i) => i.kind)).toEqual([
            'reading',
            'heading',
            'thesis',
            'idea',
            'citation',
            'idea',
            'keyline',
            'support',
            'support',
            'verbatim',
            'heading',
            'point',
            'point',
            'support',
            'heading',
            'point',
            'point',
        ]);
    });
});

const INTRO = [
    '### Ilustración de apertura',
    '',
    'Un hombre esperó toda la tarde bajo un árbol. Nadie vino.',
    '',
    '### Dónde vamos',
    '',
    'Hoy vamos a ver cómo Dios trata a un profeta enojado. Y qué nos dice a nosotros.',
    '',
    '### Lectura del pasaje: **Jonás 4:1-11**',
    '',
    '### Proposición',
    '',
    'Dios ama a los que no merecen su amor, también a nosotros.',
    '',
    '**Puntos del sermón:**',
    '',
    '1. Dios pregunta.',
    '2. Dios prepara.',
    '',
    '### Llamado final',
    '',
    'Hoy puedes volver a Dios. Como dice el texto, ***"¿no tendré yo piedad?"***',
].join('\n');

describe('bosquejo de la introducción y el cierre', () => {
    const outline = buildOutline(INTRO);

    it('la ilustración sin título da su primera oración', () => {
        expect(outline[0]).toEqual({ kind: 'support', label: 'Ilustración de apertura', text: 'Un hombre esperó toda la tarde bajo un árbol.' });
    });

    it('una sección sólo de prosa muestra su primera oración', () => {
        expect(outline).toContainEqual({ kind: 'cue', text: 'Hoy vamos a ver cómo Dios trata a un profeta enojado.' });
    });

    it('la lectura sin versículos', () => {
        expect(outline).toContainEqual({ kind: 'reading', label: 'Lectura del pasaje', text: 'Jonás 4:1-11' });
    });

    it('la proposición va completa; «Puntos del sermón:» rotula la lista', () => {
        expect(outline).toContainEqual({ kind: 'thesis', text: 'Dios ama a los que no merecen su amor, también a nosotros.' });
        const h = outline.findIndex((i) => i.kind === 'heading' && i.text === 'Puntos del sermón');
        expect(h).toBeGreaterThan(-1);
        expect(outline[h + 1]).toEqual({ kind: 'point', text: 'Dios pregunta.', ordinal: '1' });
    });

    it('el llamado final: su primera oración y la cita', () => {
        expect(outline.slice(-3)).toEqual([
            { kind: 'heading', text: 'Llamado final' },
            { kind: 'cue', text: 'Hoy puedes volver a Dios.' },
            { kind: 'citation', text: '"¿no tendré yo piedad?"' },
        ]);
    });
});

describe('bosquejo: casos sueltos', () => {
    it('negrita de tres palabras dentro de un párrafo es una idea sin número; viñetas completas', () => {
        const items = buildOutline('Dice algo. Luego **Ama la planta, no al Dios** y sigue.\n\n- *Mirar* lo que Dios prepara.');
        expect(items).toEqual([
            { kind: 'cue', text: 'Dice algo.' },
            { kind: 'idea', text: 'Ama la planta, no al Dios' },
            { kind: 'point', text: 'Mirar lo que Dios prepara.' },
        ]);
    });

    it('un párrafo larguísimo sin punto se recorta en un espacio', () => {
        const [cue] = buildOutline('palabra '.repeat(80));
        expect(cue!.kind).toBe('cue');
        const text = (cue as { text: string }).text;
        expect(text.length).toBeLessThanOrEqual(OUTLINE_CUE_MAX);
        expect(text.endsWith('palabra…')).toBe(true);
    });

    it('una cita (`>`) de varias líneas es UNA cita breve', () => {
        const items = buildOutline('> **Jonás 4:5-8** — 5 Y salió Jonás de la ciudad, y acampó hacia el oriente de la ciudad.\n> 6 Y preparó Jehová Dios una calabacera.');
        expect(items).toHaveLength(1);
        expect(items[0]!.kind).toBe('citation');
        const text = (items[0] as { text: string }).text;
        expect(text.startsWith('Jonás 4:5-8 —')).toBe(true);
        expect(text.length).toBeLessThanOrEqual(OUTLINE_CITATION_MAX);
    });

    it('versículos dentro de una sección cualquiera: ni sus números ni un rótulo vacío', () => {
        const items = buildOutline('### El texto\n\n**21** Ahora, pues, den orden.\n\n**24** Entonces cesó la obra.\n\n### Contexto\n\n- Primero');
        expect(items).toEqual([
            { kind: 'heading', text: 'Contexto' },
            { kind: 'point', text: 'Primero' },
        ]);
    });

    it('los subtítulos se reconocen también en inglés', () => {
        expect(outlineSectionKind('Reading: Jonah 4')).toBe('reading');
        expect(outlineSectionKind('Key words')).toBe('keywords');
        expect(outlineSectionKind('Cross-references')).toBe('crossrefs');
        expect(outlineSectionKind('Transition')).toBe('transition');
        expect(outlineSectionKind('**Implicaciones**')).toBe('implications');
        expect(outlineSectionKind('El profeta enojado')).toBe('body');
    });
});

describe('bosquejo y saltos de línea (LINE_BREAK_RULE)', () => {
    it('REGRESIÓN: el salto estándar del editor no deja una barra suelta en el bosquejo', () => {
        const items = buildOutline('A nivel institucional\\\nHace muchos años observé algo.\n\n1. Primero.\\\n   Debemos resistir.\n\n> Uno\\\n> Dos');
        expect(items.map((i) => ('text' in i ? i.text : '')).join(' | ')).not.toContain('\\');
    });
});

describe('bosquejo y negrita con cursiva', () => {
    it('REGRESIÓN (iPad 2026-12-07): `***…***` no deja un asterisco suelto', () => {
        const items = buildOutline('Daniel 6:4 dice que ***"buscaban ocasión para acusar a Daniel"***. Y siguió.');
        // La cita ya se ve en el pie: no se repite debajo.
        expect(items).toEqual([{ kind: 'cue', text: 'Daniel 6:4 dice que "buscaban ocasión para acusar a Daniel".' }]);
    });

    it('marcas a medias no dejan asteriscos (cursiva que abre una negrita, cuatro asteriscos)', () => {
        for (const raw of ['Dice ***a** b c d*. Y siguió.', 'Dice ****fiel de verdad siempre****. Y siguió.']) {
            const all = buildOutline(raw).map((i) => ('text' in i ? i.text : '')).join(' ');
            expect(all).not.toContain('*');
        }
    });

    it('en subtítulos y viñetas, igual', () => {
        expect(buildOutline('### ***Contexto***\n\n- ****Primero****')).toEqual([
            { kind: 'heading', text: 'Contexto' },
            { kind: 'point', text: 'Primero' },
        ]);
    });

    it('dos negritas en el párrafo, una con cursiva: no es un párrafo entero en negrita', () => {
        expect(buildOutline('**Primero** y luego ***segundo con tres palabras***.')).toEqual([
            { kind: 'cue', text: 'Primero y luego segundo con tres palabras.' },
        ]);
    });
});

/** Revisión adversarial (2026-12-07): el formato de la skill `sermon-expositivo`. */
describe('bosquejo: rótulos en negrita y secciones de la skill', () => {
    const ideas = (md: string) => buildOutline(md).filter((i) => i.kind === 'idea');

    it('el punto fuera de la negrita (`**X**.`) también es un subpunto numerado, aunque sea corto', () => {
        const md = '### Exposición bíblica\n\nLa manera algo.\n\n**La comunicación divina**. Dios habló.\n\n**Jonás huye**. Dice el texto.\n\n***Primero.*** Luego.';
        expect(ideas(md)).toEqual([
            { kind: 'idea', text: 'La comunicación divina', ordinal: '1' },
            { kind: 'idea', text: 'Jonás huye', ordinal: '2' },
            { kind: 'idea', text: 'Primero.', ordinal: '3' },
        ]);
    });

    it('un rótulo con dos puntos lleva su texto; una palabra sola en negrita no es subpunto', () => {
        expect(ideas('Intro.\n\n**Primero:** estudiar la Palabra. Y orar.\n\n**Segundo**, obedecer.')).toEqual([
            { kind: 'idea', text: 'Primero: estudiar la Palabra.', ordinal: '1' },
            { kind: 'idea', text: 'Segundo, obedecer.', ordinal: '2' },
        ]);
        expect(ideas('**Hoy** vamos a ver algo.')).toEqual([]);
    });

    it('la proposición es la tesis: en negrita, con dos puntos o como rótulo dentro de otra sección', () => {
        expect(buildOutline('### Proposición homilética\n\n**En Esdras 2 vemos cuatro marcas que debemos reflejar:**\n\n1. Una.')).toEqual([
            { kind: 'heading', text: 'Proposición homilética' },
            { kind: 'thesis', text: 'En Esdras 2 vemos cuatro marcas que debemos reflejar:' },
            { kind: 'point', text: 'Una.', ordinal: '1' },
        ]);
        expect(buildOutline('Intro.\n\n**Proposición homilética:** En Esdras 2 vemos cuatro marcas.')).toContainEqual({
            kind: 'thesis',
            text: 'En Esdras 2 vemos cuatro marcas.',
        });
    });

    it('bajo «Lectura» sin otra sección: la cita en su línea y la exposición sigue', () => {
        expect(buildOutline('### Lectura: Jonás 1:3\n\n**3** Y Jonás se levantó.\n\nY Jonás huyó.\n\n***Dios no suelta al profeta.***\n\n**Jonás huye.** Dice el texto.')).toEqual([
            { kind: 'reading', label: 'Lectura', text: 'Jonás 1:3' },
            { kind: 'thesis', text: 'Dios no suelta al profeta.' },
            { kind: 'idea', text: 'Jonás huye.', ordinal: '1' },
        ]);
        expect(buildOutline('### Lectura\n\nJonás 1:3\n\n**3** Y Jonás se levantó.')).toEqual([{ kind: 'reading', label: 'Lectura', text: 'Jonás 1:3' }]);
        // El pasaje escrito sin números de versículo no se cuela como pie.
        expect(buildOutline('### Lectura: Jonás 1:3\n\nY Jonás se levantó para huir.')).toEqual([{ kind: 'reading', label: 'Lectura', text: 'Jonás 1:3' }]);
    });

    it('una cita (`>`) entera en negrita es cita, no la frase para recordar; `#` también es subtítulo', () => {
        expect(buildOutline('> **"Dios es amor y nos busca."**')).toEqual([{ kind: 'citation', text: '"Dios es amor y nos busca."' }]);
        expect(buildOutline('# Contexto\n\n- Uno')).toEqual([
            { kind: 'heading', text: 'Contexto' },
            { kind: 'point', text: 'Uno' },
        ]);
    });

    it('los números de versículo tampoco quedan dentro de una cita', () => {
        expect(buildOutline('> **5** Y salió Jonás.\n> **6** Y preparó.')).toEqual([{ kind: 'citation', text: 'Y salió Jonás. Y preparó.' }]);
    });

    it('una comilla de cierre no termina la oración si no la precede un punto', () => {
        expect(buildOutline('Dice "amén" y "Dios es amor" y fin. Otra.')).toEqual([{ kind: 'cue', text: 'Dice "amén" y "Dios es amor" y fin.' }]);
        expect(buildOutline('Dijo: «Ven.» Y fue.')).toEqual([{ kind: 'cue', text: 'Dijo: «Ven.»' }]);
    });

    it('una cita entera en negrita es una cita, no la idea ni un subpunto', () => {
        expect(buildOutline('***"Y se sentó debajo de ella a la sombra."***\n\n**"Y se levantó Jonás"** dice el texto.\n\n**Jonás huye.** Sigue.')).toEqual([
            { kind: 'citation', text: '"Y se sentó debajo de ella a la sombra."' },
            { kind: 'citation', text: '"Y se levantó Jonás"' },
            { kind: 'idea', text: 'Jonás huye.', ordinal: '1' },
        ]);
    });

    it('apoyo en otra forma: rótulos propios de implicación, referencias sin paréntesis, autoridad en dos párrafos', () => {
        expect(buildOutline('### Implicaciones\n\n1. **Para la iglesia:** orar juntos.')).toContainEqual({ kind: 'point', text: 'Para la iglesia: orar juntos.' });
        expect(buildOutline('### Referencias cruzadas\n\n- **Filipenses 2:13** — "Dios produce el querer".')).toEqual([
            { kind: 'heading', text: 'Referencias cruzadas' },
            { kind: 'point', label: 'Filipenses 2:13', text: 'Dios produce el querer.' },
        ]);
        expect(buildOutline('### Cita de autoridad\n\n> "Dios — el Señor — cuida."\n\n— Matthew Henry, Comentario.')).toEqual([
            { kind: 'support', label: 'Cita de autoridad', text: 'Matthew Henry' },
            { kind: 'verbatim', text: 'Dios — el Señor — cuida.' },
        ]);
    });

    it('referencias como las escribe la skill: línea que presenta, versículo en viñeta', () => {
        const md = [
            '### Referencias cruzadas',
            '',
            'Lo que dice el profeta:',
            '',
            '- "Y despertó Jehová el espíritu de Zorobabel." (Hageo 1:14)',
            '',
            'El paralelo en el Nuevo Testamento:',
            '',
            '> **13** porque Dios es el que en vosotros produce así el querer como el hacer. (Filipenses 2:13)',
            '',
            '- Un versículo sin cita, igual se lee.',
        ].join('\n');
        expect(buildOutline(md)).toEqual([
            { kind: 'heading', text: 'Referencias cruzadas' },
            { kind: 'point', label: 'Hageo 1:14', text: 'Y despertó Jehová el espíritu de Zorobabel.' },
            { kind: 'point', label: 'Filipenses 2:13', text: 'porque Dios es el que en vosotros produce así el querer como el hacer.' },
            { kind: 'point', text: 'Un versículo sin cita, igual se lee.' },
        ]);
    });

    it('revisión adversarial: referencias con versión, cita en `>` sin cita propia, rangos y no-citas', () => {
        const refs = (md: string) => buildOutline(`### Referencias cruzadas\n\n${md}`).slice(1);
        // «(RVR1960)» no es la cita: gana la del comienzo.
        expect(refs('- **Filipenses 2:13** — "Porque Dios es el que produce." (RVR1960)')).toEqual([
            { kind: 'point', label: 'Filipenses 2:13', text: 'Porque Dios es el que produce.' },
        ]);
        // La cita tras una raya, en una cita `>`.
        expect(refs('Pablo lo dice así:\n\n> "Porque Dios produce el querer." — Filipenses 2:13')).toEqual([
            { kind: 'point', label: 'Filipenses 2:13', text: 'Porque Dios produce el querer.' },
        ]);
        // La línea que presenta nombra la cita y el versículo no la lleva.
        expect(refs('Como dice el salmista (Salmo 23:1):\n\n> "Jehová es mi pastor; nada me faltará."')).toEqual([
            { kind: 'point', label: 'Salmo 23:1', text: 'Jehová es mi pastor; nada me faltará.' },
        ]);
        expect(refs('- **1 Juan 4:19, 21** — "Nosotros le amamos."')[0]).toEqual({ kind: 'point', label: '1 Juan 4:19, 21', text: 'Nosotros le amamos.' });
        expect(refs('- Génesis 1:1-2:3 — la creación.')[0]).toMatchObject({ label: 'Génesis 1:1-2:3' });
        expect(refs('- San Juan 3:16 — De tal manera amó Dios.')[0]).toMatchObject({ label: 'San Juan 3:16' });
        // Un número suelto no es una cita.
        expect(refs('- Dios 3 veces lo llamó.')[0]).toEqual({ kind: 'point', text: 'Dios 3 veces lo llamó.' });
        expect(refs('- Dios cuida a los suyos (ver también el Salmo 23).')[0]).toEqual({
            kind: 'point',
            text: 'Dios cuida a los suyos (ver también el Salmo 23).',
        });
    });

    it('revisión adversarial: autoridad con raya dentro, sin espacio, o dos citas', () => {
        const auth = (md: string) => buildOutline(`### Cita de autoridad\n\n${md}`);
        expect(auth('> "La gracia — dice Pablo — no es licencia."')).toEqual([
            { kind: 'support', label: 'Cita de autoridad', text: 'La gracia — dice Pablo — no es licencia.' },
        ]);
        expect(auth('> "Cristo es todo."—Spurgeon')).toEqual([
            { kind: 'support', label: 'Cita de autoridad', text: 'Spurgeon' },
            { kind: 'verbatim', text: 'Cristo es todo.' },
        ]);
        expect(auth('> "Primera cita." — Calvino, Institución\n\n> "Segunda cita." – Agustín, Confesiones')).toEqual([
            { kind: 'support', label: 'Cita de autoridad', text: 'Calvino' },
            { kind: 'verbatim', text: 'Primera cita.' },
            { kind: 'support', label: 'Cita de autoridad', text: 'Agustín' },
            { kind: 'verbatim', text: 'Segunda cita.' },
        ]);
        // Sin comillas, la última raya es la atribución.
        expect(auth('Dios no abandona a los suyos — Matthew Henry')).toEqual([
            { kind: 'support', label: 'Cita de autoridad', text: 'Matthew Henry' },
            { kind: 'verbatim', text: 'Dios no abandona a los suyos' },
        ]);
    });

    it('la cita de autoridad sin atribución va entera en su línea; la larga se recorta', () => {
        expect(buildOutline('### Cita de autoridad\n\n> "Dios cuida."')).toEqual([{ kind: 'support', label: 'Cita de autoridad', text: 'Dios cuida.' }]);
        // Una cita de dos renglones se lee entera, sin «…».
        const quote = 'La gracia de Dios no espera a que el hombre se vuelva; sale a buscarlo al camino, a la nave y al vientre del pez, y allí lo alcanza.';
        expect(buildOutline(`### Cita de autoridad\n\n> "${quote}" — Autor`)[1]).toEqual({ kind: 'verbatim', text: quote });
        const long = buildOutline(`### Cita de autoridad\n\n> "${'palabra '.repeat(60)}" — Autor`);
        expect((long[1] as { text: string }).text.length).toBeLessThanOrEqual(280);
        expect((long[1] as { text: string }).text.endsWith('…')).toBe(true);
    });

    it('texto plano: enlaces, marcadores de fuente y guiones bajos dentro de palabras', () => {
        expect(buildOutline('Ver [el texto](https://x.y) de Dios_no_es nada [1]. Fin.')).toEqual([{ kind: 'cue', text: 'Ver el texto de Dios_no_es nada.' }]);
        expect(buildOutline('3 * 4 es doce. Fin.')).toEqual([{ kind: 'cue', text: '3 * 4 es doce.' }]);
    });
});
