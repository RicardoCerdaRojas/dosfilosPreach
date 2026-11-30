import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { sermonCentralIdea, type FidelityReport, type SermonCentralIdeaSource } from '@dosfilos/domain';
import { useSermonContraScan } from './useSermonContraScan';
import { useSermonPublishGate } from './useSermonPublishGate';

export interface PublishableSermon extends SermonCentralIdeaSource {
    id: string;
    fidelityReport?: FidelityReport | undefined;
}

/**
 * Publicar un sermón: la MISMA revisión desde cualquier lugar que publique.
 *
 * Antes la página del sermón pasaba por la revisión de posturas contrarias
 * (ADR-033) y el selector de estado del editor publicaba directo, sin
 * revisión y sin fecha de publicación. Este hook es el único camino: primero
 * las posturas contrarias, después la verificación de citas
 * (`useSermonPublishGate`), y al final `publishSermon` sobre el MISMO sermón.
 * Los diálogos los dibuja `SermonPublishDialogs`.
 */
export function useSermonPublishFlow({ onPublished }: { onPublished: () => void }) {
    const queryClient = useQueryClient();
    const publishGate = useSermonPublishGate({
        onPublished: () => {
            // La lista de sermones vive en caché: sin esto seguía diciendo «Borrador».
            void queryClient.invalidateQueries({ queryKey: ['sermons'] });
            void queryClient.invalidateQueries({ queryKey: ['sermon'] });
            onPublished();
        },
    });
    // El informe de citas con que se lanzó la publicación: la revisión de
    // posturas contrarias lo devuelve más tarde, cuando el pastor confirma.
    const informe = useRef<FidelityReport | undefined>(undefined);
    const [sermonId, setSermonId] = useState<string | null>(null);
    const contraScan = useSermonContraScan({
        onCleared: (id) => publishGate.attemptPublish(id, informe.current),
    });

    const { attempt } = contraScan;
    const publish = useCallback(
        async (sermon: PublishableSermon) => {
            informe.current = sermon.fidelityReport;
            setSermonId(sermon.id);
            await attempt(sermon.id, sermonCentralIdea(sermon));
        },
        [attempt],
    );

    return {
        publish,
        /** Buscando, registrando o publicando: el botón no se vuelve a ofrecer. */
        busy: publishGate.preparing || publishGate.publishing || contraScan.scanning || contraScan.persisting,
        sermonId,
        publishGate,
        contraScan,
    };
}

export type SermonPublishFlow = ReturnType<typeof useSermonPublishFlow>;
