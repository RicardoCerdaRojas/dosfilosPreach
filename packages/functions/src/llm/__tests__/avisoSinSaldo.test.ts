import { describe, it, expect } from 'vitest';
import {
    URL_RECARGA,
    claveDelAviso,
    cuerpoCongelado,
    sigueSiendoElIncidente,
    htmlDelAviso,
    libroEnPausa,
    masRecientesPrimero,
    type DatosDelAviso,
    type LibroEnPausa,
} from '../avisoSinSaldo';

const cuando = new Date('2026-12-09T04:25:05.057Z');

function datos(cambios: Partial<DatosDelAviso> = {}): DatosDelAviso {
    return { origen: 'extraccion', cuando, libros: [], totalDeLibros: 0, errorAlListar: null, ...cambios };
}

const sintaxis: LibroEnPausa = {
    titulo: 'Sintaxis del hebreo bíblico', autor: 'Niccacci', dueno: 'pastor@ejemplo.com', leidas: 69, totalPaginas: 78,
    pausadoEn: new Date(cuando.getTime() + 500),
};
const viejo: LibroEnPausa = { ...sintaxis, titulo: 'Gramática vieja', pausadoEn: new Date('2026-10-15T15:00:00Z') };

describe('libroEnPausa', () => {
    it('toma el avance del fin del último tramo guardado', () => {
        const l = libroEnPausa({
            title: 'Sintaxis', author: 'Niccacci', userId: 'u1', pdfPageCount: 80,
            extractionProgress: { ultimoRango: '22-69', totalPaginas: 78 }, extractionAttemptedAt: { toDate: () => cuando },
        }, 'pastor@ejemplo.com');
        expect(l).toEqual({ titulo: 'Sintaxis', autor: 'Niccacci', dueno: 'pastor@ejemplo.com', leidas: 69, totalPaginas: 78, pausadoEn: cuando });
    });

    it('sin avance usa las páginas del PDF y no inventa páginas leídas', () => {
        const l = libroEnPausa({ title: 'Corto', userId: 'u1', pdfPageCount: 12 }, null);
        expect(l.leidas).toBeNull();
        expect(l.totalPaginas).toBe(12);
    });

    it('una lectura en cola sin tramos guardados todavía se reanuda: 0 páginas leídas, no «volver a procesar»', () => {
        const l = libroEnPausa({ pdfPageCount: 78, extractionProgress: { ultimoRango: null, totalPaginas: 78 } }, null);
        expect(l.leidas).toBe(0);
        expect(htmlDelAviso({ origen: 'extraccion', cuando, libros: [l], totalDeLibros: 1, errorAlListar: null }))
            .toContain('0 de 78 páginas leídas');
    });

    it('cero páginas no es un total', () => {
        expect(libroEnPausa({ pdfPageCount: 0 }, null).totalPaginas).toBeNull();
    });

    it('sin correo del dueño muestra su uid; sin título no queda vacío', () => {
        const l = libroEnPausa({ title: '  ', userId: 'u1' }, null);
        expect(l.dueno).toBe('u1');
        expect(l.titulo).toBe('(sin título)');
        expect(l.autor).toBeNull();
    });

    it('un avance ilegible no se toma como páginas leídas', () => {
        expect(libroEnPausa({ extractionProgress: { ultimoRango: 'x-69' } }, null).leidas).toBeNull();
        expect(libroEnPausa({ extractionProgress: { ultimoRango: 69 } }, null).leidas).toBeNull();
    });
});

describe('htmlDelAviso', () => {
    it('trae el enlace para recargar', () => {
        const html = htmlDelAviso(datos());
        expect(html).toContain(`href="${URL_RECARGA}"`);
        expect(URL_RECARGA).toBe('https://aistudio.google.com/billing');
    });

    it('lista cada libro con su dueño y su avance', () => {
        const html = htmlDelAviso(datos({ libros: [sintaxis], totalDeLibros: 1 }));
        expect(html).toContain('1 libro en pausa');
        expect(html).toContain('De este corte (1)');
        expect(html).not.toContain('corte anterior');
        expect(html).toContain('Sintaxis del hebreo bíblico');
        expect(html).toContain('Niccacci');
        expect(html).toContain('pastor@ejemplo.com');
        expect(html).toContain('69 de 78 páginas leídas');
        expect(html).not.toContain('más.');
    });

    it('el título cuenta el total, no solo los que entraron en la lista', () => {
        expect(htmlDelAviso(datos({ libros: [sintaxis], totalDeLibros: 31 }))).toContain('31 libros en pausa');
        expect(htmlDelAviso(datos({ libros: [], totalDeLibros: 2 }))).not.toContain('Ningún libro');
    });

    it('en plural cuando son varios, y cuenta los que no entraron en la lista', () => {
        const html = htmlDelAviso(datos({ libros: [sintaxis, sintaxis], totalDeLibros: 5 }));
        expect(html).toContain('5 libros en pausa');
        expect(html).toContain('…y 3 más.');
    });

    it('sin libros lo dice, en vez de una lista vacía', () => {
        const html = htmlDelAviso(datos({ origen: 'asistente:exegesis' }));
        expect(html).toContain('Ningún libro quedó en pausa');
        expect(html).not.toContain('<ul>');
    });

    it('si no se pudo listar, lo dice y dice dónde buscarlos; el enlace de recarga sigue', () => {
        const html = htmlDelAviso(datos({ errorAlListar: 'deadline exceeded' }));
        expect(html).toContain('No se pudo armar la lista');
        expect(html).toContain('deadline exceeded');
        expect(html).toContain('sin-saldo');
        expect(html).toContain(URL_RECARGA);
        expect(html).not.toContain('Ningún libro');
    });

    it('escapa lo que escribe el usuario', () => {
        const html = htmlDelAviso(datos({
            libros: [{ ...sintaxis, titulo: '<script>x</script>', autor: 'A & B' }], totalDeLibros: 1,
        }));
        expect(html).not.toContain('<script>');
        expect(html).toContain('&lt;script&gt;');
        expect(html).toContain('A &amp; B');
    });

    it('un libro sin avance dice cuántas páginas tiene y que no hay tramos', () => {
        const html = htmlDelAviso(datos({ libros: [{ ...sintaxis, leidas: null }], totalDeLibros: 1 }));
        expect(html).toContain('78 páginas, sin tramos guardados: hay que volver a procesarlo');
    });

    it('separa los libros de este corte de los que seguían en pausa de antes', () => {
        const html = htmlDelAviso(datos({ libros: [viejo, sintaxis], totalDeLibros: 2 }));
        expect(html).toContain('De este corte (1)');
        expect(html).toContain('Seguían en pausa de un corte anterior (1)');
        expect(html.indexOf('Sintaxis del hebreo')).toBeLessThan(html.indexOf('corte anterior'));
        expect(html.indexOf('Gramática vieja')).toBeGreaterThan(html.indexOf('corte anterior'));
    });

    it('un libro pausado unos segundos antes del pedido cuenta como de este corte; sin fecha, como anterior', () => {
        const justoAntes = { ...sintaxis, pausadoEn: new Date(cuando.getTime() - 30_000) };
        const sinFecha = { ...sintaxis, titulo: 'Sin fecha', pausadoEn: null };
        const html = htmlDelAviso(datos({ libros: [justoAntes, sinFecha], totalDeLibros: 2 }));
        expect(html).toContain('De este corte (1)');
        expect(html.indexOf('Sin fecha')).toBeGreaterThan(html.indexOf('corte anterior'));
    });
});

describe('claveDelAviso', () => {
    it('una por incidente: el cuerpo se congela, así que el reintento repite clave y cuerpo', () => {
        expect(claveDelAviso(1)).toBe('modelo-sin-saldo-1');
        expect(claveDelAviso(1)).not.toBe(claveDelAviso(2));
    });
});

describe('masRecientesPrimero', () => {
    it('ordena por la fecha de pausa, de la más reciente a la más vieja; sin fecha al final', () => {
        const f = (iso: string) => ({ toDate: () => new Date(iso) });
        const r = masRecientesPrimero([
            { title: 'viejo', extractionAttemptedAt: f('2026-10-15T15:00:00Z') },
            { title: 'sin fecha' },
            { title: 'nuevo', extractionAttemptedAt: f('2026-12-09T04:25:06Z') },
            { title: 'medio', extractionAttemptedAt: new Date('2026-11-20T10:00:00Z') },
        ]);
        expect(r.map((x) => x.title)).toEqual(['nuevo', 'medio', 'viejo', 'sin fecha']);
    });

    it('no cambia el arreglo original', () => {
        const orig = [{ title: 'a' }, { title: 'b', extractionAttemptedAt: new Date() }];
        masRecientesPrimero(orig);
        expect(orig.map((x) => x.title)).toEqual(['a', 'b']);
    });
});

describe('cuerpoCongelado', () => {
    it('reusa el cuerpo guardado para este incidente', () => {
        expect(cuerpoCongelado({ avisoCuerpo: '<p>x</p>', avisoCuerpoPara: 5 }, 5)).toBe('<p>x</p>');
    });

    it('no reusa el de otro incidente ni uno que no es texto', () => {
        expect(cuerpoCongelado({ avisoCuerpo: '<p>x</p>', avisoCuerpoPara: 4 }, 5)).toBeNull();
        expect(cuerpoCongelado({ avisoCuerpo: 7, avisoCuerpoPara: 5 }, 5)).toBeNull();
        expect(cuerpoCongelado(undefined, 5)).toBeNull();
    });
});

describe('sigueSiendoElIncidente', () => {
    const ts = (ms: number) => ({ toMillis: () => ms });

    it('sí, si el pedido vigente es este', () => {
        expect(sigueSiendoElIncidente({ avisoPedidoEn: ts(5) }, 5)).toBe(true);
    });

    it('no, si ya empezó otro incidente o no hay pedido: un reintento viejo no pisa el cuerpo nuevo', () => {
        expect(sigueSiendoElIncidente({ avisoPedidoEn: ts(9) }, 5)).toBe(false);
        expect(sigueSiendoElIncidente({}, 5)).toBe(false);
        expect(sigueSiendoElIncidente(undefined, 5)).toBe(false);
    });
});
