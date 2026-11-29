import { ContraScanModal } from './ContraScanModal';
import { PrePublishFidelityModal } from './PrePublishFidelityModal';
import type { SermonPublishFlow } from '@/hooks/useSermonPublishFlow';

interface Props {
    flow: SermonPublishFlow;
    /** Llevar al pastor a las marcas de citas; solo donde está el panel de revisión. */
    onReviewMarkers?: () => void;
}

/** Los dos diálogos de `useSermonPublishFlow`, en el orden en que aparecen. */
export function SermonPublishDialogs({ flow, onReviewMarkers }: Props) {
    const { publishGate, contraScan, sermonId } = flow;
    return (
        <>
            <PrePublishFidelityModal
                open={publishGate.modalOpen}
                onOpenChange={publishGate.setModalOpen}
                report={publishGate.report}
                publishing={publishGate.publishing}
                onConfirmOverride={(reason) => sermonId && publishGate.confirmOverride(sermonId, reason)}
                {...(onReviewMarkers ? { onReviewMarkers } : {})}
            />
            <ContraScanModal
                open={contraScan.modalOpen}
                onOpenChange={contraScan.setModalOpen}
                centralIdea={contraScan.centralIdea}
                dissentingChunks={contraScan.dissentingChunks}
                publishing={contraScan.persisting || publishGate.preparing || publishGate.publishing}
                onProceed={contraScan.confirmProceed}
                onConsider={contraScan.confirmConsideration}
                onOverride={contraScan.confirmOverride}
            />
        </>
    );
}
