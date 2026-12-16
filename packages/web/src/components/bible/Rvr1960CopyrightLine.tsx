import { RVR1960_COPYRIGHT } from '@dosfilos/domain';
import { LocalBibleService } from '@/services/LocalBibleService';
import { cn } from '@/lib/utils';

interface Props {
    /** Las referencias cuyo texto se muestra al lado. Basta una en la RVR1960. */
    references: readonly string[];
    /**
     * La lengua con que se pidió el texto, si se pidió con una
     * (`LocalBibleService.getVerses(ref, locale)`): manda sobre el libro.
     * Sin ella, la versión sale del nombre del libro, como en LocalBibleService.
     */
    locale?: string;
    className?: string;
}

/**
 * La línea de derechos de la RVR1960 debajo de un texto bíblico que la
 * PLATAFORMA muestra por su cuenta (visores, vistas previas, el lienzo).
 *
 * Sin «Utilizado con permiso»: eso es uso comercial y el permiso escrito de la
 * Sociedad Bíblica todavía no está (ver RVR1960_COPYRIGHT en el dominio). Un
 * texto en inglés se lee en la ASV: no se atribuye a la RVR1960.
 */
export function Rvr1960CopyrightLine({ references, locale, className }: Props) {
    const esRvr1960 = references.some((ref) => {
        if (!ref.trim()) return false;
        if (locale) return !locale.startsWith('en');
        return LocalBibleService.getLanguage(ref) !== 'en';
    });
    if (!esRvr1960) return null;
    return (
        <p className={cn('text-[11px] leading-snug text-muted-foreground', className)} data-testid="rvr1960-copyright">
            {RVR1960_COPYRIGHT}
        </p>
    );
}
