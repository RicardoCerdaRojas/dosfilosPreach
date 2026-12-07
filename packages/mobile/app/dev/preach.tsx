import React, { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';

import PreachModeScreen from '@/presentation/screens/sermons/PreachModeScreen';
import { PREVIEW_SERMON_ID } from '@/core/dev/previewSermon';
import { clearPreachSession, rehearsalSessionId } from '@/data/offline/preachSession';
import { READING_MODES, type ReadingMode } from '@/core/theme/readingModes';
import { useReaderSettingsStore } from '@/presentation/state/readerSettings.store';

/**
 * Vista previa del modo púlpito con un sermón de prueba. Monta LA PANTALLA
 * REAL — no una copia — para que lo que se mira acá sea lo que se predica.
 *
 * `?section=N` abre directo en un movimiento, para revisar un caso concreto
 * sin ir tocando la pantalla. `?outline=1` lo abre en bosquejo (el simulador
 * no se puede tocar desde la terminal). Para probar el reloj y sus avisos:
 * `?target=N` fija la duración en minutos, `?start=1` borra la sesión
 * guardada y arranca el reloj en cero, y `?mode=atril` elige el modo.
 */
export default function PreachPreviewRoute() {
    const { section, outline, target, start, mode } = useLocalSearchParams<{
        section?: string;
        outline?: string;
        target?: string;
        start?: string;
        mode?: string;
    }>();
    const setOutlineView = useReaderSettingsStore((s) => s.setOutlineView);
    const setTargetMinutes = useReaderSettingsStore((s) => s.setTargetMinutes);
    const setReadingMode = useReaderSettingsStore((s) => s.setReadingMode);
    useEffect(() => {
        if (outline !== undefined) setOutlineView(outline === '1');
        const minutes = Number.parseInt(target ?? '', 10);
        if (Number.isFinite(minutes) && minutes > 0) setTargetMinutes(PREVIEW_SERMON_ID, minutes);
        if (mode && mode in READING_MODES) setReadingMode(mode as ReadingMode);
    }, [outline, target, mode, setOutlineView, setTargetMinutes, setReadingMode]);
    // Con `start=1` el reloj empieza de cero: la sesión guardada se borra
    // ANTES de montar el atril (si no, la retoma).
    const [ready, setReady] = useState(start !== '1');
    useEffect(() => {
        if (start !== '1') return;
        void Promise.all([clearPreachSession(PREVIEW_SERMON_ID), clearPreachSession(rehearsalSessionId(PREVIEW_SERMON_ID))]).then(() =>
            setReady(true),
        );
    }, [start]);
    const index = Number.parseInt(section ?? '0', 10);
    if (!ready) return null;
    return (
        <PreachModeScreen
            sermonId={PREVIEW_SERMON_ID}
            initialSectionIndex={Number.isFinite(index) && index > 0 ? index : 0}
            autoStartClock={start === '1'}
        />
    );
}
