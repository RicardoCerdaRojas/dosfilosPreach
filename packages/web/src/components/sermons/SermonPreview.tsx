import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { SermonStatusChip } from './SermonStatusChip';
import { BibleVerseDialog } from './BibleVerseDialog';
import { bibleRefFromHref, linkBibleReferences } from '@/lib/sermonBibleLinks';
import ReactMarkdown from 'react-markdown';
import { useTranslation } from 'react-i18next';
import { SERMON_REHYPE_PLUGINS, SERMON_REMARK_PLUGINS } from '@/lib/sermonMarkdown';
import { classifySermonQuote, normalizeSermonHeadings, sermonQuotesForScreen, type CitationManifest, type SermonQuoteKind } from '@dosfilos/domain';
import { CitationManifestContext, CitationMarker, wrapCitationMarkers } from '@/lib/citationMarkers';
import { cn } from '@/lib/utils';

interface SermonPreviewProps {
  title: string;
  content: string;
  authorName?: string;
  /** La fecha que se muestra arriba. Sin ella, no hay fecha. */
  date?: Date;
  /** Un texto ya armado para la fecha («Para predicar el domingo 6 de diciembre»). Gana sobre `date`. */
  dateLabel?: string | null;
  /** El rótulo de arriba del título («Serie · Jonás»). */
  eyebrow?: string | null;
  bibleReferences?: string[];
  tags?: string[];
  category?: string;
  /** Sin estado, no hay chip (el detalle lo muestra en su barra: una sola vez). */
  status?: string;
  fontSize?: number;
  /**
   * Phase B: when present, inline `[N]` markers in the prose are
   * rendered as interactive popover buttons that surface the manifest
   * entry (title/author/page/excerpt) and link to the matching
   * bibliography row. When absent (legacy sermons), markers fall back
   * to plain `[N]` text.
   */
  citationManifest?: CitationManifest;
}

type HastNode = { type: string; tagName?: string; value?: string; children?: HastNode[] };

/** El texto plano de un nodo de hast. */
function textoDe(n: HastNode | undefined): string {
  if (!n) return '';
  if (n.type === 'text') return n.value ?? '';
  return (n.children ?? []).map(textoDe).join('');
}

/** Qué es una cita (`>`), con la MISMA regla que el impreso (`classifySermonQuote`). */
export function quoteKindOf(node: HastNode | undefined): SermonQuoteKind {
  const parrafos = (node?.children ?? []).filter((c) => c.type === 'element' && c.tagName === 'p');
  const primero = (parrafos[0]?.children ?? []).find((c) => !(c.type === 'text' && !(c.value ?? '').trim()));
  const negrita = primero?.type === 'element' && (primero.tagName === 'strong' || primero.tagName === 'b') ? textoDe(primero) : null;
  return classifySermonQuote({ leadingBold: negrita, paragraphs: parrafos.map(textoDe) });
}

/**
 * Cómo se ve cada cita en pantalla (fase 4.1): la misma semántica que el
 * impreso, con los colores de pantalla de la marca.
 *  - pasaje: filete lateral; la referencia en su renglón, chica y en el color
 *    de acento; el texto en la tipografía bíblica;
 *  - extracto: filete neutro y la atribución a la derecha, en gris;
 *  - frase destacada: centrada, en la serif del sermón, con un filete corto.
 */
const ESTILO_CITA: Record<SermonQuoteKind, string> = {
  passage: cn(
    'not-italic my-8 border-l-2 border-primary/50 pl-5 font-bible text-[1.12em] font-normal leading-relaxed text-foreground',
    '[&>p:first-child>strong:first-child]:mb-1 [&>p:first-child>strong:first-child]:block [&>p:first-child>strong:first-child]:font-sans',
    '[&>p:first-child>strong:first-child]:text-[0.72em] [&>p:first-child>strong:first-child]:font-semibold [&>p:first-child>strong:first-child]:uppercase',
    '[&>p:first-child>strong:first-child]:tracking-[0.12em] [&>p:first-child>strong:first-child]:text-primary-text',
  ),
  excerpt: cn(
    'not-italic my-8 border-l-2 border-border pl-5 font-normal text-foreground',
    '[&>p:last-child]:text-right [&>p:last-child]:text-[0.85em] [&>p:last-child]:text-muted-foreground',
  ),
  highlight: cn(
    'not-italic my-10 border-0 px-4 text-center font-serif text-[1.12em] font-bold leading-snug text-foreground',
    'before:mx-auto before:mb-4 before:block before:h-px before:w-12 before:bg-primary/60 before:content-[""]',
  ),
};

export function SermonPreview({
  title,
  content,
  authorName = 'Pastor',
  date,
  dateLabel,
  eyebrow,
  bibleReferences = [],
  tags = [],
  category,
  status,
  fontSize = 18,
  citationManifest,
}: SermonPreviewProps) {
  const { t, i18n } = useTranslation('sermonDetail');

  // El versículo abierto (diálogo compartido con el púlpito).
  const [selectedReference, setSelectedReference] = useState<string | null>(null);

  // Markdown Processing for Bible Links
  const processContent = (content: string) => {
    if (!content) return '';

    // La raya del pasaje y el id del extracto se quitan como en el impreso (fase 4.1).
    // Los títulos pegados con `#`, en el formato de Preach (D2: también al leer).
    let processed = sermonQuotesForScreen(normalizeSermonHeadings(content));

    // Step 1: Normalize line breaks
    processed = processed.replace(/\n\n+/g, '\n\n'); // Multiple newlines -> double newline (paragraph)

    // Step 2: Convert HTML breaks to newlines
    processed = processed.replace(/<br\s*\/?>\s*<br\s*\/?>/gi, '\n\n');
    processed = processed.replace(/<br\s*\/?>/gi, '\n');

    // Step 3: Add Bible reference links (sin emoji: fase 4.1)
    processed = linkBibleReferences(processed);

    // Step 4: Wrap numeric citation markers (`[1]`, `[1, 3]`) into
    // spans the markdown renderer hands to `<CitationMarker>`. Runs
    // AFTER Bible-link wrapping so it can't collide with Bible markdown
    // links (regex requires a digit immediately after `[`).
    if (citationManifest && citationManifest.entries.length > 0) {
      processed = wrapCitationMarkers(processed);
    }

    return processed;
  };

  const components = {
    a: ({ node, ...props }: any) => {
      const href = props.href || '';
      // Referencias bíblicas: un botón de verdad (foco y teclado), sin emoji.
      if (href.startsWith('#bible-')) {
        const ref = bibleRefFromHref(href);
        // Textos viejos guardaron el enlace con «📖» adentro.
        const children = typeof props.children === 'string' ? props.children.replace(/^📖\s*/, '') : props.children;
        return (
          <button
            type="button"
            // Hereda mayúsculas y espaciado de la referencia del pasaje (el preflight los anula en botones).
            className="inline font-semibold [letter-spacing:inherit] [text-transform:inherit] text-primary-text underline decoration-dotted decoration-1 underline-offset-4 hover:decoration-solid focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setSelectedReference(ref);
            }}
            aria-label={t('manuscript.openPassage', { ref })}
            data-testid="sermon-bible-ref"
          >
            {children}
          </button>
        );
      }
      return <a {...props} className="text-primary-text underline hover:opacity-80" target="_blank" rel="noopener noreferrer" />;
    },
    blockquote: ({ node, ...props }: any) => {
      const kind = quoteKindOf(node);
      return <blockquote {...props} data-quote-kind={kind} className={ESTILO_CITA[kind]} />;
    },
    h2: ({ node, ...props }: any) => <h2 {...props} className="mt-10 mb-3 font-serif text-[1.35em] font-bold text-foreground" />,
    h3: ({ node, ...props }: any) => <h3 {...props} className="mt-8 mb-2 font-serif text-[1.15em] font-bold text-foreground" />,
    // Phase B: inline citation marker popovers.
    span: ({ node, ...props }: any) => {
      if (props['data-cite-id']) return <CitationMarker {...props} />;
      return <span {...props} />;
    },
  };

  const fecha = dateLabel ?? (date ? date.toLocaleDateString(i18n.language, { dateStyle: 'long' }) : null);
  const autor = authorName && authorName !== 'Pastor' ? authorName : null;

  return (
    <div className="bg-background min-h-full">
      <article className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        {/* Cabecera (fase 4.2): serie, título sobrio, pasaje y la fecha de
            predicación. Entra con un fundido corto; nada si el sistema pide
            menos movimiento (4.6). */}
        <header
          className="mx-auto max-w-[62ch] space-y-3 border-b pb-8 text-center motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-300"
          data-testid="sermon-manuscript-header"
        >
          {eyebrow && (
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-text">{eyebrow}</p>
          )}
          <h1 className="font-serif text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl">{title}</h1>
          {bibleReferences.length > 0 && (
            <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-bible text-xl text-primary-text">
              {bibleReferences.map((ref, index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => setSelectedReference(ref)}
                  className="font-semibold underline decoration-dotted decoration-1 underline-offset-4 hover:decoration-solid focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={t('manuscript.openPassage', { ref })}
                >
                  {ref}
                </button>
              ))}
            </p>
          )}
          {(fecha || autor) && (
            <p className="text-sm text-muted-foreground">
              {[fecha, autor].filter(Boolean).join(' · ')}
            </p>
          )}
          {status && (
            <div className="flex justify-center pt-1">
              <SermonStatusChip status={status} />
            </div>
          )}
        </header>

        {/* D1 — la medida va en CARACTERES, no en píxeles. 62 ch es lectura
            sentada y en silencio; el púlpito usa 48. */}
        <div
          className="prose prose-lg max-w-none dark:prose-invert sermon-content transition-[font-size] duration-200 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500 motion-safe:delay-100 motion-safe:fill-mode-both"
          style={{ fontSize: `${fontSize}px`, maxWidth: '62ch', marginInline: 'auto' }}
          data-testid="sermon-manuscript-body"
        >
          <style>{`
            .sermon-content p {
              margin-top: 1.25em !important;
              margin-bottom: 1.25em !important;
            }
            .sermon-content p:first-child {
              margin-top: 0 !important;
            }
            .sermon-content blockquote p:first-of-type::before,
            .sermon-content blockquote p:last-of-type::after {
              content: none;
            }
            .sermon-content blockquote p {
              margin-top: 0.6em !important;
              margin-bottom: 0.6em !important;
            }
          `}</style>
          <CitationManifestContext.Provider value={citationManifest}>
            <ReactMarkdown
              components={components}
              remarkPlugins={SERMON_REMARK_PLUGINS}
              rehypePlugins={SERMON_REHYPE_PLUGINS}
            >
              {processContent(content)}
            </ReactMarkdown>
          </CitationManifestContext.Provider>
        </div>

        {(tags.length > 0 || category) && (
          <footer className="mx-auto max-w-[62ch] border-t pt-8">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('sections.tagsAndCategory')}
            </h2>
            <div className="flex flex-wrap gap-2">
              {category && (
                <Badge variant="outline" className="border-primary/30 bg-primary/5 px-3 py-1 text-sm">
                  {category}
                </Badge>
              )}
              {tags.map((tag, i) => (
                <Badge key={i} variant="outline" className="px-3 py-1 text-sm">
                  {tag}
                </Badge>
              ))}
            </div>
          </footer>
        )}
      </article>

      <BibleVerseDialog reference={selectedReference} onClose={() => setSelectedReference(null)} />
    </div>
  );
}
