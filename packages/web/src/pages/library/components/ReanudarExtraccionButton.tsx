import { Loader2, PlayCircle } from 'lucide-react';
import type { LibraryResourceEntity } from '@dosfilos/domain';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n';
import { puedeReanudar } from '../puedeReanudar';

interface ReanudarExtraccionButtonProps {
    resource: LibraryResourceEntity;
    onResume?: () => void;
    isResuming?: boolean;
}

/**
 * «Reanudar» en la tarjeta de un libro cuya lectura en cola se cortó.
 *
 * Vive aparte de `ResourceCard`, que ya excede el límite de tamaño: decide
 * solo si se muestra (con `puedeReanudar`) y no suma lógica a la tarjeta.
 */
export function ReanudarExtraccionButton({ resource, onResume, isResuming }: ReanudarExtraccionButtonProps) {
    const { t } = useTranslation('library');
    if (!onResume || !puedeReanudar(resource)) return null;
    const etiqueta = t('card.actions.resume');
    return (
        <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 text-primary hover:text-primary"
            onClick={onResume}
            disabled={isResuming}
            title={etiqueta}
            aria-label={etiqueta}
        >
            {isResuming ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-4 w-4" />}
        </Button>
    );
}
