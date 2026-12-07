import React, { useEffect } from 'react';
import { useLocalSearchParams } from 'expo-router';

import PreachModeScreen from '@/presentation/screens/sermons/PreachModeScreen';
import { PREVIEW_SERMON_ID } from '@/core/dev/previewSermon';
import { useReaderSettingsStore } from '@/presentation/state/readerSettings.store';

/**
 * Vista previa del modo púlpito con un sermón de prueba. Monta LA PANTALLA
 * REAL — no una copia — para que lo que se mira acá sea lo que se predica.
 *
 * `?section=N` abre directo en un movimiento, para revisar un caso concreto
 * sin ir tocando la pantalla. `?outline=1` lo abre en bosquejo (el simulador
 * no se puede tocar desde la terminal).
 */
export default function PreachPreviewRoute() {
    const { section, outline } = useLocalSearchParams<{ section?: string; outline?: string }>();
    const setOutlineView = useReaderSettingsStore((s) => s.setOutlineView);
    useEffect(() => {
        if (outline !== undefined) setOutlineView(outline === '1');
    }, [outline, setOutlineView]);
    const index = Number.parseInt(section ?? '0', 10);
    return (
        <PreachModeScreen
            sermonId={PREVIEW_SERMON_ID}
            initialSectionIndex={Number.isFinite(index) && index > 0 ? index : 0}
        />
    );
}
