import { forwardRef, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import { useTranslation } from 'react-i18next';
import { extractSections, sermonContentWithMarks, slugifyHeader } from '@dosfilos/domain';
import type { SermonMark } from '@dosfilos/application';
import { SERMON_REHYPE_PLUGINS, SERMON_REMARK_PLUGINS } from '@/lib/sermonMarkdown';
import { linkBibleReferences } from '@/lib/sermonBibleLinks';
import { cn } from '@/lib/utils';
import { MARK_COLOR_CLASS as COLOR } from './markColors';

function textoDe(children: unknown): string {
    if (typeof children === 'string') return children;
    if (Array.isArray(children)) return children.map(textoDe).join('');
    if (children && typeof children === 'object' && 'props' in (children as object)) return textoDe((children as { props?: { children?: unknown } }).props?.children);
    return '';
}

interface Props {
    title: string;
    bibleReferences: readonly string[];
    content: string;
    marks: readonly SermonMark[];
    fontSize: number;
    onRemoveMark: (id: string) => void;
    onOpenReference: (ref: string) => void;
}

/**
 * El texto del sermón en el púlpito (fase 5, sacado de la página de 709
 * líneas). Dibuja los resaltados de la CUENTA —los mismos de la tablet— sobre
 * el texto crudo de cada sección (`sermonContentWithMarks`), y marca cada
 * `##` con su sección (`data-section-slug`) para saber dónde cae lo que el
 * pastor selecciona. Las referencias bíblicas son botones.
 */
export const PreachManuscript = forwardRef<HTMLDivElement, Props>(({ title, bibleReferences, content, marks, fontSize, onRemoveMark, onOpenReference }, ref) => {
    const { t } = useTranslation('sermonDetail');
    const secciones = useMemo(() => extractSections(content), [content]);
    const texto = useMemo(() => {
        let md = sermonContentWithMarks(content, marks as never);
        md = md.replace(/\n\n+/g, '\n\n').replace(/<br\s*\/?>\s*<br\s*\/?>/gi, '\n\n').replace(/<br\s*\/?>/gi, '\n');
        return linkBibleReferences(md);
    }, [content, marks]);

    // Los `##` en orden: el N-ésimo encabezado es la N-ésima sección del dominio
    // (mismo slug que la tablet, también con títulos repetidos).
    let indice = 0;
    const components = {
        a: ({ node, ...props }: any) => {
            const href: string = props.href || '';
            if (href.startsWith('#bible-')) {
                const r = decodeURIComponent(href.replace('#bible-', ''));
                const hijos = typeof props.children === 'string' ? props.children.replace(/^📖\s*/, '') : props.children;
                return (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onOpenReference(r);
                        }}
                        className="inline font-semibold text-primary-text underline decoration-dotted decoration-1 underline-offset-4 focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={t('manuscript.openPassage', { ref: r })}
                    >
                        {hijos}
                    </button>
                );
            }
            return <a {...props} className="text-primary-text underline" target="_blank" rel="noopener noreferrer" />;
        },
        mark: ({ node, ...props }: any) => {
            const id = props['data-annotation-id'] as string | undefined;
            const subrayado = props['data-style'] === 'underline';
            const tachado = props['data-style'] === 'strike';
            if (!id) return <mark {...props} />;
            return (
                <mark
                    data-annotation-id={id}
                    role="button"
                    tabIndex={0}
                    aria-label={t('marks.remove')}
                    title={t('marks.remove')}
                    onClick={(e) => {
                        e.stopPropagation();
                        onRemoveMark(id);
                    }}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onRemoveMark(id);
                        }
                    }}
                    className={cn(
                        'cursor-pointer rounded-sm px-0.5 text-inherit focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        subrayado ? 'bg-transparent underline decoration-primary decoration-2 underline-offset-4' : tachado ? 'bg-transparent line-through decoration-2' : COLOR[props['data-color']] ?? COLOR.yellow,
                    )}
                >
                    {props.children}
                </mark>
            );
        },
        blockquote: ({ node, ...props }: any) => <blockquote {...props} className="my-6 rounded-r border-l-4 border-primary/40 bg-muted/20 py-3 pl-4 pr-4 not-italic" />,
        h2: ({ node, ...props }: any) => {
            const s = secciones[indice++];
            const slug = s?.slug ?? slugifyHeader(textoDe(props.children));
            return <h2 {...props} id={`preach-section-${slug}`} data-section-slug={slug} className="mb-4 mt-8 scroll-mt-24 text-2xl font-bold" />;
        },
        h3: ({ node, ...props }: any) => <h3 {...props} className="mb-3 mt-6 text-xl font-semibold" />,
    };

    return (
        <div ref={ref} data-testid="preach-manuscript">
            <div className="mb-12 text-center">
                <h1 className="font-delivery font-bold text-muted-foreground" style={{ fontSize: `${Math.min(fontSize * 1.5, 48)}px` }}>
                    {title}
                </h1>
                {bibleReferences.length > 0 && (
                    <p className="mt-2 text-muted-foreground" style={{ fontSize: `${fontSize * 0.7}px` }}>
                        {bibleReferences.join(' • ')}
                    </p>
                )}
            </div>
            <div
                className="prose prose-lg max-w-none font-delivery transition-[font-size] duration-200 dark:prose-invert prose-headings:font-bold prose-headings:text-foreground prose-p:text-foreground prose-strong:text-foreground"
                style={{ fontSize: `${fontSize}px`, maxWidth: '48ch', marginInline: 'auto', lineHeight: 1.55 }}
            >
                <style>{`
                    .prose p { margin-top: 1.25em !important; margin-bottom: 1.25em !important; }
                    .prose p:first-child { margin-top: 0 !important; }
                    .prose blockquote p:first-of-type::before, .prose blockquote p:last-of-type::after { content: none; }
                `}</style>
                <ReactMarkdown components={components} remarkPlugins={SERMON_REMARK_PLUGINS} rehypePlugins={SERMON_REHYPE_PLUGINS}>
                    {texto}
                </ReactMarkdown>
            </div>
        </div>
    );
});
PreachManuscript.displayName = 'PreachManuscript';
