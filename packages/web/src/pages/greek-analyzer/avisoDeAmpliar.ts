import { GREEK_INSIGHT_PROMPT_VERSION, type GreekVerseInsight } from '@dosfilos/domain';

/**
 * Qué aviso de «Ampliar análisis» mostrar sobre un análisis guardado, o
 * ninguno si ya es de la versión vigente.
 *
 * El aviso aparece por VERSIÓN (adivinar por campos falló antes), pero su
 * texto decía siempre «anterior a las claves exegéticas». Las claves llegaron
 * en la v2; después vinieron la función de cada palabra (v12), las lecturas de
 * la estructura (v11) y las revisiones del profesor (v15, v16). Un análisis
 * con claves y versión vieja (Stg 3:17, 2026-12) recibía un aviso falso.
 */
export function avisoDeAmpliar(insight: Pick<GreekVerseInsight, 'promptVersion' | 'keyInsights'>): 'expandPitch' | 'expandPitchNewer' | null {
    const version = insight.promptVersion ?? 1;
    if (version === GREEK_INSIGHT_PROMPT_VERSION) return null;
    const tieneClaves = version >= 2 || (insight.keyInsights?.length ?? 0) > 0;
    return tieneClaves ? 'expandPitchNewer' : 'expandPitch';
}
