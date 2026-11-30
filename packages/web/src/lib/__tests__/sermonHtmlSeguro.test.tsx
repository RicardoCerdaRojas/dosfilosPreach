import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '@testing-library/react';
import ReactMarkdown from 'react-markdown';

import { SERMON_REHYPE_PLUGINS, SERMON_REMARK_PLUGINS, rehypeSermonSafe } from '../sermonMarkdown';

const dibujar = (md: string) =>
    render(<ReactMarkdown remarkPlugins={SERMON_REMARK_PLUGINS} rehypePlugins={SERMON_REHYPE_PLUGINS}>{md}</ReactMarkdown>).container;

describe('el HTML dentro del sermón se limpia (revisión de seguridad, 2026-11-30)', () => {
    it('REGRESIÓN: iframe, script, objetos y formularios no llegan a la página', () => {
        const c = dibujar([
            'Antes <iframe srcdoc="<script>alert(1)</script>"></iframe> después.',
            '',
            '<script>alert(2)</script>',
            '',
            '<object data="x.swf"></object><embed src="x"><form action="https://mal"><button>OK</button></form>',
            '',
            '<svg><a href="javascript:alert(3)">x</a></svg><style>body{display:none}</style>',
        ].join('\n'));
        expect(c.querySelector('iframe, script, object, embed, form, button, svg, style')).toBeNull();
        expect(c.textContent).not.toMatch(/alert/);
        expect(c.textContent).toContain('Antes');
        expect(c.textContent).toContain('después.');
    });

    it('REGRESIÓN: atributos de evento y enlaces con esquemas peligrosos se quitan', () => {
        const c = dibujar([
            '<img src="x" onerror="alert(1)"> <u onclick="alert(2)" style="position:fixed">subrayado</u>',
            '',
            '<a href="javascript:alert(3)">uno</a> <a href=" JaVaScRiPt:alert(4)">dos</a> <a href="data:text/html,x">tres</a>',
            '',
            '[cuatro](javascript:alert(5)) <img src="data:image/svg+xml,x">',
        ].join('\n'));
        const html = c.innerHTML;
        expect(html).not.toMatch(/onerror|onclick|style=|javascript:|data:/i);
        expect(c.querySelector('u')?.textContent).toBe('subrayado');
        expect([...c.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['uno', 'dos', 'tres', 'cuatro']);
    });

    it('lo que el contenido real usa queda igual: br, sup, u, listas, títulos, énfasis', () => {
        const c = dibujar('Texto<sup>1</sup> con <u>subrayado</u>,<br>salto <em>y</em> <strong>fuerza</strong>.\n\n<ul><li>uno</li></ul>\n\n<h2>H</h2>');
        for (const sel of ['sup', 'u', 'br', 'em', 'strong', 'ul li', 'h2']) expect(c.querySelector(sel), sel).not.toBeNull();
    });

    it('las notas al pie de gfm siguen enlazadas', () => {
        const c = dibujar('Texto[^1].\n\n[^1]: La nota.');
        const ref = c.querySelector('a[data-footnote-ref]');
        expect(ref?.getAttribute('href')).toBe('#user-content-fn-1');
        expect(c.querySelector('#user-content-fn-1')).not.toBeNull();
    });

    it('las marcas de cita (data-cite-id), los enlaces normales y los internos siguen funcionando', () => {
        const c = dibujar('Dice <span data-cite-id="1,3">[1, 3]</span>. [Sitio](https://ejemplo.org) y [📖 Juan 3:16](#bible-Juan%203%3A16).');
        expect(c.querySelector('span[data-cite-id="1,3"]')).not.toBeNull();
        expect(c.querySelector('a[href="https://ejemplo.org"]')).not.toBeNull();
        expect(c.querySelector('a[href="#bible-Juan%203%3A16"]')).not.toBeNull();
    });

    it('una etiqueta desconocida se quita pero deja su texto; la casilla de tarea queda quieta', () => {
        const c = dibujar('<marquee>se lee</marquee> <custom-x>igual</custom-x>\n\n- [x] hecha');
        expect(c.querySelector('marquee, custom-x')).toBeNull();
        expect(c.textContent).toContain('se lee');
        expect(c.textContent).toContain('igual');
        const casilla = c.querySelector('input');
        expect(casilla?.getAttribute('type')).toBe('checkbox');
        expect(casilla?.hasAttribute('disabled')).toBe(true);
    });

    it('un input que no es casilla se vuelve casilla quieta', () => {
        const c = dibujar('<input type="text" value="x" autofocus onfocus="alert(1)">');
        const i = c.querySelector('input');
        expect(i?.getAttribute('type')).toBe('checkbox');
        expect(i?.outerHTML).not.toMatch(/onfocus|autofocus|value/);
    });
});

describe('rehypeSermonSafe, sin react-markdown delante', () => {
    // react-markdown ya quita `javascript:` de los enlaces; el plugin no debe
    // depender de eso (el lienzo u otro lector podría cambiar `urlTransform`).
    const el = (tagName: string, properties: Record<string, unknown>) => ({ type: 'element', tagName, properties, children: [] as any[] });
    const limpiar = (...children: any[]) => {
        const tree = { type: 'root', children };
        rehypeSermonSafe()(tree as any);
        return tree.children as any[];
    };

    it('quita href y src con esquemas peligrosos, aun con espacios o controles delante', () => {
        const [a, b, c, ok] = limpiar(
            el('a', { href: 'javascript:alert(1)' }),
            el('a', { href: '\u0001 java\tscript:alert(1)' }),
            el('a', { href: 'data:text/html,x' }),
            el('a', { href: 'https://ejemplo.org' }),
        );
        expect(a.properties.href).toBeUndefined();
        expect(b.properties.href).toBeUndefined();
        expect(c.properties.href).toBeUndefined();
        expect(ok.properties.href).toBe('https://ejemplo.org');
    });

    it('REGRESIÓN: clases libres no pasan (capa fija sobre la página pública); las de la app sí', () => {
        const [capa, resaltado, codigo] = limpiar(
            el('div', { className: ['fixed', 'inset-0', 'z-50', 'bg-background'] }),
            el('mark', { className: ['bg-yellow-200', 'dark:bg-yellow-900/40', 'rounded', 'px-0.5', 'cursor-pointer', 'absolute'], dataHighlightId: 'h1' }),
            el('code', { className: ['language-js'] }),
        );
        expect(capa.properties.className).toBeUndefined();
        expect(resaltado.properties.className).toEqual(['bg-yellow-200', 'dark:bg-yellow-900/40', 'rounded', 'px-0.5', 'cursor-pointer']);
        expect(resaltado.properties.dataHighlightId).toBe('h1');
        expect(codigo.properties.className).toEqual(['language-js']);
    });

    it('ids solo con el prefijo de remark; imágenes fuera', () => {
        const [a, b] = limpiar(el('h2', { id: 'root' }), el('li', { id: 'user-content-fn-1' }), el('img', { src: 'https://x/p.gif' }));
        expect(a.properties.id).toBeUndefined();
        expect(b.properties.id).toBe('user-content-fn-1');
        expect(limpiar(el('img', { src: 'https://x/p.gif' }))).toEqual([]);
    });

    it('una casilla sin `disabled` queda quieta igual', () => {
        const [i] = limpiar(el('input', { type: 'checkbox', checked: true }));
        expect(i.properties).toEqual({ type: 'checkbox', checked: true, disabled: true });
    });
});

describe('todos los que dibujan el sermón usan el paso que limpia', () => {
    const SRC = join(__dirname, '../..');
    it.each(['components/sermons/SermonPreview.tsx', 'pages/sermons/preach/PreachManuscript.tsx', 'components/canvas-chat/MarkdownRenderer.tsx', 'pages/public/sermon.tsx'])('%s', (file) => {
        const source = readFileSync(join(SRC, file), 'utf8');
        expect(source).toContain('rehypePlugins={SERMON_REHYPE_PLUGINS}');
        expect(source).not.toMatch(/rehypePlugins=\{\[rehypeRaw\]\}/);
    });
});
