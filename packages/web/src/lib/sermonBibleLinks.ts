/**
 * Las referencias bíblicas del texto de un sermón como enlaces `#bible-…`,
 * que el detalle y el púlpito dibujan como botones que abren el versículo.
 * UNA copia para los dos (fase 5; antes cada pantalla tenía la suya).
 *
 * Incluye nombres en inglés (textos pegados de comentarios). Un texto que ya
 * es enlace no se vuelve a envolver.
 */
export const SERMON_BIBLE_REF_PATTERN = /(?:^|[^\wáéíóúñ])((?:[1-3]\s?)?(?:Génesis|Genesis|Gén|Gen|Gn|Éxodo|Exodo|Exodus|Éx|Ex|Levítico|Levitico|Leviticus|Lev|Lv|Números|Numeros|Numbers|Núm|Num|Nm|Deuteronomio|Deut|Deuteronomy|Dt|Josué|Josue|Joshua|Jos|Jueces|Jue|Judges|Jc|Rut|Ruth|Rt|Samuel|Sam|S|Reyes|Rey|Kings|Kgs|R|Crónicas|Cronicas|Chronicles|Chr|Cr|Esdras|Esd|Ezra|Ezr|Nehemías|Nehemias|Nehemiah|Neh|Ne|Ester|Est|Esther|Et|Job|Jb|Salmos?|Psalms?|Sal|Sl|Ps|Proverbios|Prov|Proverbs|Pr|Prv|Eclesiastés|Eclesiastes|Ecclesiastes|Ecl|Ec|Cantares|Cantar|Song of Solomon|Songs|Cnt|Ct|Isaías|Isaias|Isaiah|Is|Isa|Jeremías|Jeremias|Jeremiah|Jer|Jr|Lamentaciones|Lam|Lamentations|Lm|Ezequiel|Ezeq|Ezekiel|Ez|Daniel|Dan|Dn|Oseas|Os|Hosea|Joel|Jl|Amós|Amos|Am|Abdías|Abdias|Obadiah|Abd|Ab|Jonás|Jonas|Jonah|Jon|Miqueas|Miq|Micah|Mi|Nahúm|Nahum|Nah|Na|Habacuc|Habakkuk|Hab|Sofonías|Sofonias|Zephaniah|Sof|Hageo|Hag|Haggai|Zacarías|Zacarias|Zechariah|Zac|Zc|Malaquías|Malaquias|Malachi|Mal|Mateo|Mat|Matthew|Matt|Mt|Marcos|Mar|Mark|Mk|Mr|Lucas|Luc|Luke|Lk|Lm|Juan|Jn|John|Hechos|Hch|Hec|Acts|Ac|Romanos|Rom|Romans|Ro|Rm|Corintios|Cor|Corinthians|Co|Gálatas|Galatas|Galatians|Gál|Gal|Ga|Efesios|Ef|Ephesians|Eph|Efe|Filipenses|Fil|Philippians|Phil|Php|Fp|Colosenses|Col|Colossians|Tesalonicenses|Tes|Thessalonians|Thess|Ts|Th|Timoteo|Tim|Timothy|Ti|Tito|Tit|Titus|Filemón|Filemon|Philemon|Phm|Flm|Flmn|Hebreos|Heb|Hebrews|He|Santiago|Sant|James|Jas|Stg|Pedro|Ped|Peter|Pet|Pe|Pt|P|Judas|Jud|Jude|Apocalipsis|Apoc|Ap|Revelation|Rev)\s*\d+[:.]\d+(?:[-–]\d+)?)/gi;

/**
 * «Salmo 1:1-3; 1:6»: lo que sigue con «;» y es capítulo:versículo hereda el
 * libro de la referencia anterior. Se enlaza solo «1:6» (el texto no cambia)
 * y el versículo que abre es «Salmo 1:6». Con «,» no: «Juan 3:16, 10:30 de
 * la mañana» es una hora. Un versículo suelto («; 18») tampoco, y corta la
 * cadena. Un rango que cruza capítulos («1:6-8:9») no se enlaza a medias.
 */
const CONTINUACION = /(\[[^\][\n]+\]\(#bible-([^)\s]+)\))((?:\s*;\s*\d+:\d+(?:[-–]\d+)?(?![\d:–-]))+)/g;
const UNA_CONTINUACION = /(\s*;\s*)(\d+:\d+(?:[-–]\d+)?)/g;

/** El libro sale del destino del enlace, no del texto: los viejos dicen «📖 Juan 3:16». */
function libroDe(destino: string): string | null {
    let ref: string;
    try {
        ref = decodeURIComponent(destino);
    } catch {
        return null;
    }
    return /^(.*?)\s*\d+[:.]/.exec(ref.replace(/^📖\s*/u, ''))?.[1]?.trim() || null;
}

function enlazarContinuaciones(markdown: string): string {
    return markdown.replace(CONTINUACION, (todo: string, enlace: string, destino: string, resto: string) => {
        const libro = libroDe(destino);
        if (!libro) return todo;
        const siguientes = resto.replace(UNA_CONTINUACION, (_c, sep: string, cv: string) => {
            const ref = `${libro} ${cv}`;
            return `${sep}[${cv}](#bible-${encodeURIComponent(ref)})`;
        });
        return `${enlace}${siguientes}`;
    });
}

export function linkBibleReferences(markdown: string): string {
    return enlacesEnTitulosHtml(enlazarContinuaciones(linkBibleReferences1(markdown)));
}

/**
 * El púlpito pasa cada `##` a `<h2 data-section-slug>` (HTML) antes de
 * enlazar, y dentro de HTML el markdown no se lee: el enlace salía crudo,
 * «Lectura: [Esdras 4:6-7](#bible-…)» (D4 de la corrección de títulos). En
 * esos renglones el enlace va como `<a>`, que el púlpito abre igual.
 */
const TITULO_HTML = /^<h[1-6][\s>].*<\/h[1-6]>\s*$/;
const ENLACE_BIBLICO = /\[([^\][\n]+)\]\((#bible-[^)\s"]+)\)/g;

function enlacesEnTitulosHtml(markdown: string): string {
    if (!markdown.includes('<h')) return markdown;
    return markdown
        .split('\n')
        .map((l) => (TITULO_HTML.test(l) ? l.replace(ENLACE_BIBLICO, '<a href="$2">$1</a>') : l))
        .join('\n');
}

function linkBibleReferences1(markdown: string): string {
    return markdown.replace(SERMON_BIBLE_REF_PATTERN, (match: string, ref: string, offset: number, string: string) => {
        const antes = string.slice(Math.max(0, offset - 10), offset);
        const despues = string.slice(offset + match.length, Math.min(string.length, offset + match.length + 20));
        if (antes.includes('[📖') || despues.includes('](#bible-') || antes.includes('#bible-')) return match;
        const prefijo = match.slice(0, match.length - ref.length);
        const r = ref.trim();
        return `${prefijo}[${r}](#bible-${encodeURIComponent(r)})`;
    });
}

/**
 * La referencia de un enlace `#bible-…`. Un `%` suelto en el texto («100%»)
 * hace que `decodeURIComponent` lance y tumbe el render (revisión de los
 * títulos): entonces vale el texto tal cual.
 */
export function bibleRefFromHref(href: string): string {
    const crudo = href.replace('#bible-', '');
    try {
        return decodeURIComponent(crudo);
    } catch {
        return crudo;
    }
}
