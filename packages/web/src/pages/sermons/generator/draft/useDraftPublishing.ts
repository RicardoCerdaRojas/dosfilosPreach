import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import type { TFunction } from 'i18next';
import { exegesisService, sermonService, type VerifySermonCitationsOutput } from '@dosfilos/application';
import { wizardWouldOverwriteEdits } from '@dosfilos/domain';
import { useSermonContraScan } from '@/hooks/useSermonContraScan';
import { useConfirm } from '@/hooks/useConfirm';

export interface DraftPublishingInput {
    draft: any;
    exegesis: any;
    sermonId: string | null;
    userId: string | undefined;
    /** El sermón completo ya renderizado — lo que se guarda y se publica. */
    getFullContent: () => string;
    /** Limpia el asistente al salir publicado. */
    reset: () => void;
    t: TFunction;
}

/**
 * LAS DOS COMPUERTAS ANTES DEL PÚLPITO, Y EL ORDEN ENTRE ELLAS.
 *
 * Publicar no es un guardado: es la acción por la que un texto llega a una
 * congregación. Pasa por dos filtros en secuencia y ninguno de los dos es un
 * muro:
 *
 *   1. CONTRA-SCAN (ADR-033) — busca en su biblioteca lo que CONTRADICE la idea
 *      central y se lo muestra antes de publicar. Con el flag apagado despeja de
 *      inmediato y el flujo queda igual que antes.
 *   2. VERIFICADOR DE CITAS (PR #218) — compara cada cita contra el corpus del
 *      sermón. Es determinista (subcadena + Jaccard, sin llamada al modelo por
 *      cita), así que cuesta menos de 50 ms.
 *
 * SI EL VERIFICADOR FALLA, SE PUEDE PUBLICAR IGUAL. Es una red de seguridad, no
 * una reja: que nuestro chequeo se caiga no puede dejar a un pastor sin poder
 * publicar el domingo. Se muestra el diálogo en su estado "no disponible" y él
 * decide con la advertencia a la vista.
 */
export function useDraftPublishing(input: DraftPublishingInput) {
    const navigate = useNavigate();
    const { t } = input;
    const [publishing, setPublishing] = useState(false);
    const [verificationDialogOpen, setVerificationDialogOpen] = useState(false);
    const [verifying, setVerifying] = useState(false);
    const [verificationResult, setVerificationResult] = useState<VerifySermonCitationsOutput | null>(null);

    const contraScan = useSermonContraScan({ onCleared: () => verificarCitas() });
    /** El sermón ya estaba publicado: las revisiones corren igual, pero no hay que publicarlo. */
    const yaPublicado = useRef(false);
    const { confirm, confirmDialog } = useConfirm();

    /** ¿Hay con qué guardar o publicar? Los cuatro se necesitan siempre. */
    const listo = () => Boolean(input.draft && input.userId && input.exegesis && input.sermonId);

    /** Los campos del sermón que se persisten desde el borrador vigente. */
    const camposDelSermon = () => ({
        title: input.draft.title,
        content: input.getFullContent(),
        bibleReferences: [input.exegesis.passage],
        tags: input.exegesis.keyWords.map((kw: any) => kw.original),
    });

    /**
     * Escribe el sermón RENDERIZADO en `content` (el autoguardado solo toca
     * `wizardProgress.draft`, que la página del sermón no lee).
     *
     * Desde la fase 2 (D2) el asistente y el editor trabajan sobre el MISMO
     * sermón: si el texto se corrigió en el editor después de la última vez
     * que lo escribió el asistente, se pregunta antes de reemplazarlo. «Conservar»
     * deja el texto corregido y sigue. Devuelve el estado del sermón.
     */
    const escribirTexto = async (): Promise<{ estado: string | undefined }> => {
        const campos = camposDelSermon();
        const actual = await sermonService.getSermon(input.sermonId!);
        let conservar = false;
        if (actual && wizardWouldOverwriteEdits(actual, campos.content)) {
            conservar = !(await confirm({
                title: t('drafting.editedOutside.title'),
                body: t('drafting.editedOutside.body'),
                confirmLabel: t('drafting.editedOutside.replace'),
                cancelLabel: t('drafting.editedOutside.keep'),
                destructive: true,
            }));
        }
        await sermonService.saveWizardRendering(input.sermonId!, campos, { keepContent: conservar });
        return { estado: actual?.status };
    };

    const guardarYSalir = async () => {
        try {
            if (input.sermonId && input.draft && input.exegesis) {
                await escribirTexto();
            }
        } catch (error) {
            console.error('[draft] no se pudo persistir al guardar y salir', error);
        }
        toast.success(t('drafting.success.saved'));
        navigate('/dashboard');
    };

    /** Abre la secuencia de compuertas. */
    const publicar = async () => {
        if (!listo()) {
            toast.error(t('drafting.errors.noDraft'));
            return;
        }
        // La idea central es la tesis del pastor (prohibida al modelo); si el
        // sermón no la tiene, el título es lo más cercano que hay.
        const ideaCentral = input.draft.pastoralSeed?.centralIdea?.trim() || input.draft.title;

        // Se guarda el texto ANTES de las compuertas: revisan lo guardado.
        let estado: string | undefined;
        try {
            ({ estado } = await escribirTexto());
        } catch (error) {
            console.error('[draft] no se pudo guardar el texto antes de publicar', error);
            toast.error(t('drafting.errors.publishing'));
            return;
        }
        // Archivado: se guardó el texto, pero publicar pide desarchivarlo antes.
        if (estado === 'archived') {
            toast.info(t('drafting.errors.archived'));
            return;
        }
        // Ya publicado: es el mismo sermón, así que lo guardado YA es lo
        // publicado. Igual pasa por las mismas revisiones que la primera vez
        // (antes cada republicación creaba una copia y las corría; revisión
        // adversarial); al final no hay nada que publicar, solo se avisa.
        yaPublicado.current = estado === 'published';

        await contraScan.attempt(input.sermonId!, ideaCentral);
    };

    /** Segunda compuerta — corre cuando el contra-scan despeja. */
    const verificarCitas = async () => {
        if (!listo()) return;
        setVerificationDialogOpen(true);
        setVerifying(true);
        setVerificationResult(null);
        try {
            setVerificationResult(
                await exegesisService.verifySermonCitations.execute({
                    ownerId: input.userId!,
                    sermonId: input.sermonId!,
                }),
            );
        } catch (error) {
            console.error('[draft] la verificación de citas falló', error);
            // Red de seguridad caída ≠ publicación bloqueada: se muestra el
            // diálogo vacío con su advertencia y el pastor decide.
            //
            // `hasLibraryManifest` se declara desde el borrador, no en `false`:
            // el sermón SÍ puede traer citas ancladas a su biblioteca, y decir
            // que no las tiene porque nuestro verificador se cayó sería acusarlo
            // de no citar cuando citó.
            setVerificationResult({
                sourceKind: null,
                sourceCorpusLength: 0,
                hasLibraryManifest: Boolean(input.draft?.citationManifest?.entries?.length),
                citations: [],
            });
        } finally {
            setVerifying(false);
        }
    };

    /** Publicación real, tras las compuertas: el MISMO sermón (D2). */
    const publicarAhora = async () => {
        if (!listo()) return;
        setVerificationDialogOpen(false);
        setPublishing(true);
        try {
            if (yaPublicado.current) {
                toast.success(t('drafting.success.updatedPublished'));
            } else {
                await sermonService.publishSermon(input.sermonId!);
                toast.success(t('drafting.success.published'));
            }
            input.reset();
            navigate(`/dashboard/sermons/${input.sermonId}`);
        } catch (error) {
            console.error(error);
            toast.error(t('drafting.errors.publishing'));
        } finally {
            setPublishing(false);
        }
    };

    return {
        publishing,
        contraScan,
        verificationDialogOpen,
        setVerificationDialogOpen,
        verifying,
        verificationResult,
        guardarYSalir,
        publicar,
        publicarAhora,
        /** El diálogo de «versión nueva»; quien usa el hook lo renderiza. */
        confirmDialog,
    };
}
