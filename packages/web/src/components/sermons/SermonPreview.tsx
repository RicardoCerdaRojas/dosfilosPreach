import { useState, useEffect } from 'react';
import { BookOpen } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { SermonStatusChip } from './SermonStatusChip';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ReactMarkdown from 'react-markdown';
import { useTranslation } from 'react-i18next';
import { SERMON_REHYPE_PLUGINS, SERMON_REMARK_PLUGINS } from '@/lib/sermonMarkdown';
import { LocalBibleService } from '@/services/LocalBibleService';
import { classifySermonQuote, sermonQuotesForScreen, type CitationManifest, type SermonQuoteKind } from '@dosfilos/domain';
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

  // Bible Viewer State
  const [selectedReference, setSelectedReference] = useState<string | null>(null);
  const [bibleText, setBibleText] = useState<string | null>(null);
  const [bibleVersion, setBibleVersion] = useState<string>('');
  const [loadingBible, setLoadingBible] = useState(false);

  const fetchBibleText = async (ref: string) => {
    setLoadingBible(true);
    setBibleText(null);
    try {
      await new Promise(resolve => setTimeout(resolve, 300));
      const text = LocalBibleService.getVerses(ref);
      if (text) {
        setBibleText(text);
        setBibleVersion(LocalBibleService.getVersionName(ref));
      } else {
        setBibleText(t('preachMode.bible.notFound'));
        setBibleVersion('');
      }
    } catch (error) {
      console.error('Error fetching bible text:', error);
      setBibleText(t('preachMode.bible.notFound'));
    } finally {
      setLoadingBible(false);
    }
  };

  useEffect(() => {
    if (selectedReference) {
      fetchBibleText(selectedReference);
    }
  }, [selectedReference]);

  // Bible Reference Pattern (Robust) - includes Full English and Spanish book names
  const BIBLE_REF_PATTERN = /(?:^|[^\wáéíóúñ])((?:[1-3]\s?)?(?:Génesis|Genesis|Gén|Gen|Gn|Éxodo|Exodo|Exodus|Éx|Ex|Levítico|Levitico|Leviticus|Lev|Lv|Números|Numeros|Numbers|Núm|Num|Nm|Deuteronomio|Deut|Deuteronomy|Dt|Josué|Josue|Joshua|Jos|Jueces|Jue|Judges|Jc|Rut|Ruth|Rt|Samuel|Sam|S|Reyes|Rey|Kings|Kgs|R|Crónicas|Cronicas|Chronicles|Chr|Cr|Esdras|Esd|Ezra|Ezr|Nehemías|Nehemias|Nehemiah|Neh|Ne|Ester|Est|Esther|Et|Job|Jb|Salmos?|Psalms?|Sal|Sl|Ps|Proverbios|Prov|Proverbs|Pr|Prv|Eclesiastés|Eclesiastes|Ecclesiastes|Ecl|Ec|Cantares|Cantar|Song of Solomon|Songs|Cnt|Ct|Isaías|Isaias|Isaiah|Is|Isa|Jeremías|Jeremias|Jeremiah|Jer|Jr|Lamentaciones|Lam|Lamentations|Lm|Ezequiel|Ezeq|Ezekiel|Ez|Daniel|Dan|Dn|Oseas|Os|Hosea|Joel|Jl|Amós|Amos|Am|Abdías|Abdias|Obadiah|Abd|Ab|Jonás|Jonas|Jonah|Jon|Miqueas|Miq|Micah|Mi|Nahúm|Nahum|Nah|Na|Habacuc|Habakkuk|Hab|Sofonías|Sofonias|Zephaniah|Sof|Hageo|Hag|Haggai|Zacarías|Zacarias|Zechariah|Zac|Zc|Malaquías|Malaquias|Malachi|Mal|Mateo|Mat|Matthew|Matt|Mt|Marcos|Mar|Mark|Mk|Mr|Lucas|Luc|Luke|Lk|Lm|Juan|Jn|John|Hechos|Hch|Hec|Acts|Ac|Romanos|Rom|Romans|Ro|Rm|Corintios|Cor|Corinthians|Co|Gálatas|Galatas|Galatians|Gál|Gal|Ga|Efesios|Ef|Ephesians|Eph|Efe|Filipenses|Fil|Philippians|Phil|Php|Fp|Colosenses|Col|Colossians|Tesalonicenses|Tes|Thessalonians|Thess|Ts|Th|Timoteo|Tim|Timothy|Ti|Tito|Tit|Titus|Filemón|Filemon|Philemon|Phm|Flm|Flmn|Hebreos|Heb|Hebrews|He|Santiago|Sant|James|Jas|Stg|Pedro|Ped|Peter|Pet|Pe|Pt|P|Judas|Jud|Jude|Apocalipsis|Apoc|Ap|Revelation|Rev)\s*\d+[:.]\d+(?:[-–]\d+)?)/gi;

  // Markdown Processing for Bible Links
  const processContent = (content: string) => {
    if (!content) return '';

    // La raya del pasaje y el id del extracto se quitan como en el impreso (fase 4.1).
    let processed = sermonQuotesForScreen(content);

    // Step 1: Normalize line breaks
    processed = processed.replace(/\n\n+/g, '\n\n'); // Multiple newlines -> double newline (paragraph)

    // Step 2: Convert HTML breaks to newlines
    processed = processed.replace(/<br\s*\/?>\s*<br\s*\/?>/gi, '\n\n');
    processed = processed.replace(/<br\s*\/?>/gi, '\n');

    // Step 3: Add Bible reference links (sin emoji: fase 4.1)
    processed = processed.replace(BIBLE_REF_PATTERN, (match, ref, offset, string) => {
      // Prevent double-processing if already inside a markdown link
      const substringBefore = string.slice(Math.max(0, offset - 10), offset);
      const substringAfter = string.slice(offset + match.length, Math.min(string.length, offset + match.length + 20));

      if (substringBefore.includes('[📖') || substringAfter.includes('](#bible-') || substringBefore.includes('#bible-')) {
        return match;
      }

      const prefix = match.slice(0, match.length - ref.length);
      const trimmedRef = ref.trim();
      return `${prefix}[${trimmedRef}](#bible-${encodeURIComponent(trimmedRef)})`;
    });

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
        const ref = decodeURIComponent(href.replace('#bible-', ''));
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

      <Dialog open={!!selectedReference} onOpenChange={(open) => !open && setSelectedReference(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-bible text-xl">
              <BookOpen className="h-5 w-5 text-primary-text" aria-hidden />
              {selectedReference}
            </DialogTitle>
          </DialogHeader>
          <div className="min-h-[100px] py-4">
            {loadingBible ? (
              <div className="flex justify-center py-8" role="status">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              </div>
            ) : (
              <div className="max-h-[60vh] overflow-y-auto pr-2 font-bible text-lg leading-relaxed">
                {bibleText}
              </div>
            )}
            <div className="mt-4 text-right text-xs text-muted-foreground">
              {bibleVersion && t('preachMode.bible.source', { version: bibleVersion })}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
