import { Stack } from 'expo-router';

/**
 * La Biblia es UNA pantalla. Antes eran cuatro rutas —biblioteca, lector,
 * búsqueda— porque el selector de libro y el de versión eran destinos. Ahora
 * son controles del lector, así que el stack tiene una sola pantalla.
 *
 * Y una sola INSTANCIA (`dangerouslySingular` con id fijo): abrir un pasaje
 * desde Inicio le cambia los parámetros al lector que ya está abierto, en
 * vez de apilar otro encima con la tinta, la versión y el historial en cero.
 */
const ONE_READER = () => 'bible-reader';

export default function BibleLayout() {
    return (
        <Stack screenOptions={{ headerShown: false }} initialRouteName="index">
            <Stack.Screen name="index" dangerouslySingular={ONE_READER} />
        </Stack>
    );
}
