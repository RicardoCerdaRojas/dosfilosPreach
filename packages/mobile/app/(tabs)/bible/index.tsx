import { useLocalSearchParams } from 'expo-router';

import { parsePassageParams } from '@/core/utils/biblePassageRoute';
import BibleReaderScreen from '@/presentation/screens/bible/BibleReaderScreen';

// El lector ES la Biblia: una sola pantalla con controles, no cuatro destinos.
// Un pasaje pedido desde otra pantalla (Inicio, una marca, el sermón) llega
// por parámetros: `/bible?book=JOH&chapter=3&verse=16&at=…`.
export default function BibleTab() {
    const params = useLocalSearchParams();
    return <BibleReaderScreen request={parsePassageParams(params)} />;
}
