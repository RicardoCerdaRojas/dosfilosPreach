import { describe, expect, it } from 'vitest';
import { buildAnnotationAnchor, rehomeAnnotations, resolveAnnotationAnchor } from '../SermonAnnotation';
import { extractSectionsWithBody } from '../../services/sermonSections';

/** Un sermón escrito en blanco desde `###`: antes era un solo bloque. */
const escrito = [
    '### Introducción',
    '',
    'Dios volvió a hablar por medio de Hageo.',
    '',
    '### I. La Palabra reanima la obra',
    '',
    'Se levantaron y comenzaron a reedificar la casa de Dios.',
    '',
    '### II. La providencia defiende la obra',
    '',
    'Una orden para el que vino a investigar. Se levantaron otra vez.',
].join('\n');

/** La marca como se guardó cuando todo el sermón era `preambulo`. */
function marcaVieja<E extends object>(texto: string, extra?: E, en = escrito) {
    const start = en.indexOf(texto);
    expect(start).toBeGreaterThanOrEqual(0);
    return { id: 'm1', ...buildAnnotationAnchor('preambulo', en, start, start + texto.length), ...(extra ?? ({} as E)) };
}

describe('rehomeAnnotations', () => {
    const secciones = extractSectionsWithBody(escrito);

    it('el sermón ahora tiene movimientos y ya no hay `preambulo`', () => {
        expect(secciones.map((s) => s.slug)).toEqual(['introduccion', 'i-la-palabra-reanima-la-obra', 'ii-la-providencia-defiende-la-obra']);
    });

    it('la marca de un movimiento que ya no existe va al movimiento donde está su texto, y se resuelve ahí', () => {
        const [m] = rehomeAnnotations([marcaVieja('reedificar la casa de Dios', { color: 'yellow' })], secciones);
        expect(m!.sectionSlug).toBe('i-la-palabra-reanima-la-obra');
        expect(m!.color).toBe('yellow');
        const cuerpo = secciones[1]!.body;
        const r = resolveAnnotationAnchor(m!, cuerpo)!;
        expect(cuerpo.slice(r.start, r.end)).toBe('reedificar la casa de Dios');
        expect(m!.offset).toBe(r.start);
    });

    it('con el texto en dos movimientos, gana el del contexto que coincide', () => {
        // «Se levantaron» está en I y en II.
        const primera = marcaVieja('Se levantaron');
        const at = escrito.lastIndexOf('Se levantaron');
        const segunda = { id: 'm2', ...buildAnnotationAnchor('preambulo', escrito, at, at + 'Se levantaron'.length) };
        const [a, b] = rehomeAnnotations([primera, segunda], secciones);
        expect(a!.sectionSlug).toBe('i-la-palabra-reanima-la-obra');
        expect(b!.sectionSlug).toBe('ii-la-providencia-defiende-la-obra');
        expect(b!.offset).toBe(secciones[2]!.body.indexOf('Se levantaron'));
    });

    it('en empate de contexto gana el primer movimiento', () => {
        const sola = { id: 'x', sectionSlug: 'perdido', offset: 0, length: 4, exact: 'obra', prefix: 'la ', suffix: '' };
        const dos = [
            { slug: 'a', body: 'la obra' },
            { slug: 'b', body: 'la obra' },
        ];
        expect(rehomeAnnotations([sola], dos)[0]!.sectionSlug).toBe('a');
    });

    it('la marca cuyo texto se borró de su movimiento no se muda a una coincidencia suelta', () => {
        // El contexto guardado es el de «Dios volvió a hablar»; «Se levantaron» de I o II no coincide en nada.
        const propia = { ...marcaVieja('Dios volvió a hablar'), sectionSlug: 'introduccion', exact: 'Se levantaron' };
        const [m] = rehomeAnnotations([propia], secciones);
        expect(m).toBe(propia);
    });

    it('la marca que está bien en su movimiento no se mueve (todo su contexto coincide)', () => {
        const cuerpo = secciones[1]!.body;
        const at = cuerpo.indexOf('reedificar');
        const bien = { id: 'b', ...buildAnnotationAnchor('i-la-palabra-reanima-la-obra', cuerpo, at, at + 10) };
        expect(rehomeAnnotations([bien], secciones)[0]).toBe(bien);
    });

    it('REVISIÓN: con texto antes del primer `###`, `preambulo` sigue existiendo pero chico: la marca vieja igual se muda', () => {
        const conLectura = `Lectura: Esdras 1:1-4. Dios despierta.\n\n${escrito}`;
        const secs = extractSectionsWithBody(conLectura);
        expect(secs[0]!.slug).toBe('preambulo');
        // Un glifo en «Dios» de «Dios volvió a hablar»: el preámbulo también dice «Dios».
        const glifo = marcaVieja('Dios volvió', undefined, conLectura);
        const enDios = { ...glifo, exact: 'Dios', length: 4, suffix: conLectura.slice(glifo.offset + 4, glifo.offset + 44) };
        const [g, r] = rehomeAnnotations([enDios, marcaVieja('reedificar la casa', undefined, conLectura)], secs);
        expect(g!.sectionSlug).toBe('introduccion');
        expect(secs[1]!.body.startsWith('Dios', g!.offset)).toBe(true);
        expect(r!.sectionSlug).toBe('i-la-palabra-reanima-la-obra');
    });

    it('REVISIÓN: entre movimientos manda el contexto, no la posición guardada del sermón entero', () => {
        // La proposición se repite al final de I y en la Conclusión (corta y al final del sermón).
        const prop = 'Dios termina lo que empieza.';
        const largo = 'Texto del punto. '.repeat(300);
        const antes = `### I. Uno\n\n${largo}Así que: ${prop} Sigue el punto.\n\n### Conclusión\n\nRecuerda: ${prop} Amén.`;
        const secs = extractSectionsWithBody(antes);
        const at = antes.lastIndexOf(prop);
        const m = { id: 'p', ...buildAnnotationAnchor('preambulo', antes, at, at + prop.length) };
        const [r] = rehomeAnnotations([m], secs);
        expect(r!.sectionSlug).toBe('conclusion');
        expect(secs[1]!.body.startsWith(prop, r!.offset)).toBe(true);
    });

    it('empate con su propio movimiento: se queda (mudarse pide coincidir ESTRICTAMENTE mejor)', () => {
        // 12 caracteres de contexto en los dos, de 23 guardados.
        const marca = { id: 'x', sectionSlug: 'b', offset: 0, length: 4, exact: 'obra', prefix: 'Esta es la ', suffix: ' nueva y más' };
        const dos = [
            { slug: 'a', body: 'Esta es la obra vieja' },
            { slug: 'b', body: 'Esta es la obra vieja' },
        ];
        expect(rehomeAnnotations([marca], dos)[0]).toBe(marca);
        // Uno más en `a` y se muda.
        const mejor = [{ slug: 'a', body: 'Esta es la obra nvieja' }, dos[1]!];
        expect(rehomeAnnotations([marca], mejor)[0]!.sectionSlug).toBe('a');
    });

    it('una coincidencia de pocos caracteres (menos de 10) no alcanza para mudar una marca huérfana', () => {
        const marca = { id: 'x', sectionSlug: 'perdido', offset: 0, length: 4, exact: 'obra', prefix: 'xx la ', suffix: ' de Dios zz' };
        // 3 + 4 = 7 caracteres: «la » y « de ».
        expect(rehomeAnnotations([marca], [{ slug: 'a', body: 'la obra de Pablo' }])[0]).toBe(marca);
        // 3 + 8 = 11: alcanza.
        expect(rehomeAnnotations([marca], [{ slug: 'a', body: 'la obra de Dios' }])[0]!.sectionSlug).toBe('a');
    });

    it('la que no aparece en ningún movimiento queda igual (sigue oculta, no se borra)', () => {
        const perdida = { ...marcaVieja('Dios volvió a hablar'), exact: 'texto que se borró' };
        expect(rehomeAnnotations([perdida], secciones)[0]).toBe(perdida);
    });

    it('sin texto guardado, o sin el sermón cargado, nada cambia', () => {
        const vacia = { ...marcaVieja('Dios volvió a hablar'), exact: '' };
        expect(rehomeAnnotations([vacia], secciones)[0]).toBe(vacia);
        const vieja = marcaVieja('Dios volvió a hablar');
        expect(rehomeAnnotations([vieja], [])[0]).toBe(vieja);
    });

    it('el sermón antiguo, que sí tiene `preambulo`, no mueve sus marcas', () => {
        const conPreambulo = extractSectionsWithBody('texto suelto arriba\n\n## Uno\n\ntexto suelto');
        const vieja = { id: 'p', sectionSlug: 'preambulo', offset: 0, length: 5, exact: 'texto', prefix: '', suffix: ' suelto arriba' };
        expect(rehomeAnnotations([vieja], conPreambulo)[0]).toBe(vieja);
    });
});
